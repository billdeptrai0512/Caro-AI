-- Run once in Supabase > SQL Editor. The game can only add rows; only you can read them.

create table diary (
    id bigint generated always as identity primary key,
    at timestamptz not null default now(),
    name text not null check (name in ('visit', 'start', 'win', 'lose', 'ad', 'watched', 'next')),
    level smallint not null check (level between 1 and 3),
    line text check (length(line) <= 40),
    player uuid, -- a random number per browser, not a person
    seconds int check (seconds between 0 and 86400)
);

alter table diary enable row level security;
revoke all on diary from anon, authenticated;
grant insert (name, level, line, player, seconds) on diary to anon;
create policy "the game adds rows" on diary for insert to anon with check (true);

-- day by day
create view days with (security_invoker = true) as
select (at at time zone 'Asia/Ho_Chi_Minh')::date as day,
    count(distinct player) as players,
    count(*) filter (where name = 'visit') as visits,
    count(*) filter (where name = 'start') as rounds,
    count(*) filter (where name = 'ad') as ad_clicks,
    count(*) filter (where name = 'watched') as ads_watched,
    count(distinct player) filter (where name = 'win' and level = 3) as champions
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

-- each player on each level
create view players with (security_invoker = true) as
select player, level,
    count(*) filter (where name = 'start') as rounds,
    count(*) filter (where name = 'win') as won,
    count(*) filter (where name = 'ad') as ad_clicks,
    sum(seconds) as seconds,
    max(at) as last_seen
from diary where player is not null group by player, level order by player, level;

-- which lines make people play on
create view lines with (security_invoker = true) as
select level, line,
    count(*) filter (where name in ('win', 'lose')) as shown,
    count(*) filter (where name = 'next') as played_on,
    round(100.0 * count(*) filter (where name = 'next') / nullif(count(*) filter (where name in ('win', 'lose')), 0)) as percent
from diary where line is not null group by level, line order by level, percent desc;

revoke all on days, levels, players, lines from anon, authenticated;
