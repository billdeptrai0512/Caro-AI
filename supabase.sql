-- Run once in Supabase > SQL Editor, for a new project. The game can only add rows; only you can read them.
-- The function in supabase/functions/play notes who started, won and lost; the browser notes the rest.

create table diary (
    id bigint generated always as identity primary key,
    at timestamptz not null default now(),
    name text not null check (name in ('visit', 'start', 'win', 'lose', 'shown', 'ad', 'watched', 'next')), -- shown: an ending banner with its line
    level smallint not null check (level between 1 and 4),
    line text check (length(line) <= 40),
    player uuid, -- a random number per browser, not a person
    seconds int check (seconds between 0 and 86400)
);

alter table diary enable row level security;
revoke all on diary from anon, authenticated;
grant insert (name, level, line, player, seconds) on diary to anon;
create policy "the game adds rows" on diary for insert to anon
    with check (name in ('visit', 'shown', 'ad', 'watched', 'next') and seconds is null);
grant insert on diary to service_role;

-- the round each player is in, and the level they have reached
create table rounds (
    player uuid primary key,
    level smallint not null default 1 check (level between 1 and 4),
    round uuid not null,
    moves smallint[] not null, -- cells in the order they were played
    turn smallint not null,    -- how many there are
    is_over boolean not null default false,
    started_at timestamptz     -- the player's first mark
);

alter table rounds enable row level security;
revoke all on rounds from anon, authenticated;
grant select, insert, update on rounds to service_role;

-- every finished round, to learn how players play
create table games (
    id bigint generated always as identity primary key,
    at timestamptz not null default now(),
    player uuid not null,
    level smallint not null,
    winner text not null check (winner in ('x', 'o')), -- x: the player, o: the bot
    moves smallint[] not null -- cells in the order they were played; the winner made the last one
);

alter table games enable row level security;
revoke all on games from anon, authenticated;
grant insert on games to service_role;

-- day by day
create view days with (security_invoker = true) as
select (at at time zone 'Asia/Ho_Chi_Minh')::date as day,
    count(distinct player) as players,
    count(*) filter (where name = 'visit') as visits,
    count(*) filter (where name = 'start') as rounds,
    count(*) filter (where name = 'ad') as ad_clicks,
    count(*) filter (where name = 'watched') as ads_watched,
    count(distinct player) filter (where name = 'win' and level = 4) as champions
from diary group by 1 order by 1 desc;

-- level by level
create view levels with (security_invoker = true) as
select level,
    count(distinct player) filter (where name = 'start') as players,
    count(distinct player) filter (where name = 'win') as winners,
    count(*) filter (where name = 'start') as rounds,
    count(*) filter (where name = 'win') as won,
    count(*) filter (where name = 'lose') as lost,
    count(distinct player) filter (where name = 'ad') as ad_players,
    count(*) filter (where name = 'ad') as ad_clicks,
    count(*) filter (where name = 'watched') as ads_watched,
    round(percentile_cont(.5) within group (order by seconds)) as median_seconds_per_round,
    round(1.0 * sum(seconds) / nullif(count(distinct player) filter (where seconds is not null), 0)) as seconds_per_player
from diary group by level order by level;

-- which lines make people play on
create view lines with (security_invoker = true) as
select level, line,
    count(*) filter (where name = 'shown') as shown,
    count(*) filter (where name = 'next') as played_on,
    round(100.0 * count(*) filter (where name = 'next') / nullif(count(*) filter (where name = 'shown'), 0)) as percent
from diary where line is not null group by level, line order by level, percent desc;

revoke all on days, levels, lines from anon, authenticated;

-- at most 1000 calls a minute from one address, so nobody fills the tables with rubbish
-- not much lower: many phones on 4G share one address
create unlogged table hits (
    address text primary key,
    minute timestamptz not null,
    calls int not null
);

alter table hits enable row level security;
revoke all on hits from anon, authenticated;

create function hit(address text) returns void language plpgsql security definer set search_path = '' as $$
declare now_minute timestamptz := date_trunc('minute', now()); total int;
begin
    insert into public.hits as h values (hit.address, now_minute, 1)
        on conflict on constraint hits_pkey do update
        set calls = case when h.minute = now_minute then h.calls + 1 else 1 end, minute = now_minute
        returning h.calls into total;
    if total > 1000 then raise sqlstate 'PT429' using message = 'slow down'; end if; -- the API answers 429
    -- addresses are not kept
    if total = 1 then
        delete from public.hits where ctid in
            (select ctid from public.hits where minute < now_minute - interval '10 minutes' for update skip locked);
    end if;
end $$;

revoke execute on function hit from public, anon, authenticated;
grant execute on function hit to service_role;

-- the browser writes to the diary without the referee
create function hit_diary() returns trigger language plpgsql security definer set search_path = '' as $$
declare
    headers json := nullif(current_setting('request.headers', true), '')::json;
    address text := coalesce(headers->>'cf-connecting-ip', split_part(headers->>'x-forwarded-for', ',', 1));
begin
    if address is not null then perform public.hit(address); end if;
    return new;
end $$;

revoke execute on function hit_diary from public, anon, authenticated;

create trigger hit_diary before insert on diary for each row when (current_user = 'anon') execute function hit_diary();

-- the names players gave themselves; delete a row to take a bad one off the leaderboard
create table names (
    player uuid primary key,
    name text not null check (length(name) between 1 and 20)
);

alter table names enable row level security;
revoke all on names from anon, authenticated;

-- level by level: the ten fastest winners, and the player who asks
-- never gives out the number of a player: whoever knows it can play as them
-- ponytail: reads every win each time, keep the best of each player in a table when that gets slow
create or replace function leaderboard(me uuid, nickname text default null)
returns table (place bigint, name text, level smallint, seconds int, is_me boolean)
language plpgsql security definer set search_path = '' as $$
begin
    if nickname is not null then
        insert into public.names values (me, nickname)
            on conflict on constraint names_pkey do update set name = excluded.name;
    end if;
    return query
    with best as (
        select distinct on (d.player, d.level) d.player, d.level, d.seconds, d.at from public.diary d
        where d.name = 'win' and d.seconds is not null and d.player is not null
        order by d.player, d.level, d.seconds, d.at
    ), ranked as (
        select row_number() over (partition by b.level order by b.seconds, b.at) as place, b.* from best b
    )
    select r.place, n.name, r.level, r.seconds, r.player = me
    from ranked r left join public.names n on n.player = r.player
    where r.place <= 10 or r.player = me order by r.level, r.place;
end $$;

revoke execute on function leaderboard from public, anon, authenticated;
grant execute on function leaderboard to service_role;

-- level by level: how many players there were, how many tried again before winning it, and how many gave up:
-- they never won it and have not played any level for a day
-- ponytail: reads the whole diary each time, like the leaderboard
create or replace function level_stats()
returns table (level smallint, played bigint, retried bigint, quit bigint)
language sql stable security definer set search_path = '' as $$
    with marks as (
        select d.player, d.level, d.name, d.at,
            min(d.at) filter (where d.name = 'win') over (partition by d.player, d.level) as won_at,
            max(d.at) over (partition by d.player) as last_at
        from public.diary d
        where d.name in ('start', 'win', 'lose') and d.player is not null
    ), tries as (
        select m.player, m.level, m.won_at, m.last_at,
            count(*) filter (where m.name = 'start' and (m.won_at is null or m.at <= m.won_at)) as rounds
        from marks m group by m.player, m.level, m.won_at, m.last_at
    )
    select t.level, count(*), count(*) filter (where t.rounds > 1),
        count(*) filter (where t.won_at is null and t.last_at < now() - interval '1 day')
    from tries t group by t.level order by t.level
$$;

revoke execute on function level_stats from public, anon, authenticated;
grant execute on function level_stats to service_role;
