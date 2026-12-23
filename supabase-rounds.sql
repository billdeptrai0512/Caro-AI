-- Run once in Supabase > SQL Editor, after supabase.sql.
-- From here on only the function in supabase/functions/play notes who started, won and lost.

-- the round each player is in, and the level they have reached
create table rounds (
    player uuid primary key,
    level smallint not null default 1 check (level between 1 and 3),
    round uuid not null,
    moves smallint[] not null, -- cells in the order they were played
    turn smallint not null,    -- how many there are
    is_over boolean not null default false,
    started_at timestamptz     -- the player's first mark
);

alter table rounds enable row level security;
revoke all on rounds from anon, authenticated;
grant select, insert, update on rounds to service_role;
grant insert on diary to service_role;

-- the public key can no longer write 'start', 'win' or 'lose'
drop policy "the game adds rows" on diary;
create policy "the game adds rows" on diary for insert to anon
    with check (name in ('visit', 'shown', 'ad', 'watched', 'next') and seconds is null);

-- 'shown': an ending banner with its line, which only the browser knows
alter table diary drop constraint diary_name_check;
alter table diary add constraint diary_name_check
    check (name in ('visit', 'start', 'win', 'lose', 'shown', 'ad', 'watched', 'next'));

-- which lines make people play on (win and lose: the rows from before this change)
create or replace view lines with (security_invoker = true) as
select level, line,
    count(*) filter (where name in ('shown', 'win', 'lose')) as shown,
    count(*) filter (where name = 'next') as played_on,
    round(100.0 * count(*) filter (where name = 'next') / nullif(count(*) filter (where name in ('shown', 'win', 'lose')), 0)) as percent
from diary where line is not null group by level, line order by level, percent desc;
