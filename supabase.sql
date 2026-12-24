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
    moves smallint[] not null -- cells in the order they were played; the bot opens the even levels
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

-- which lines make people play on (win and lose: the rows from before 'shown')
create view lines with (security_invoker = true) as
select level, line,
    count(*) filter (where name in ('shown', 'win', 'lose')) as shown,
    count(*) filter (where name = 'next') as played_on,
    round(100.0 * count(*) filter (where name = 'next') / nullif(count(*) filter (where name in ('shown', 'win', 'lose')), 0)) as percent
from diary where line is not null group by level, line order by level, percent desc;

revoke all on days, levels, lines from anon, authenticated;

-- who lost to the boss and who beat it: the game shows these two numbers, so everybody can read them (and nothing else)
-- ponytail: counts the whole diary each time, add an index on level when it gets slow
create view boss as
select count(distinct player) filter (where name = 'lose') as losers,
    count(distinct player) filter (where name = 'win') as winners
from diary where level = 4;

revoke all on boss from anon, authenticated;
grant select on boss to anon;

-- at most 300 calls a minute from one address, so nobody fills the tables with rubbish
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
    if total > 300 then raise sqlstate 'PT429' using message = 'slow down'; end if; -- the API answers 429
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
