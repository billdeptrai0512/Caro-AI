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
