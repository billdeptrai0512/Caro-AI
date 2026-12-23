-- Run once in Supabase > SQL Editor. The game can only add rows; only you can read them.

create table diary (
    id bigint generated always as identity primary key,
    at timestamptz not null default now(),
    name text not null check (name in ('visit', 'start', 'win', 'lose', 'ad', 'next')),
    level smallint not null check (level between 1 and 3),
    line text check (length(line) <= 40)
);

alter table diary enable row level security;
revoke all on diary from anon, authenticated;
grant insert (name, level, line) on diary to anon;
create policy "the game adds rows" on diary for insert to anon with check (true);

-- where players stop, level by level
create view levels with (security_invoker = true) as
select level,
    count(*) filter (where name = 'visit') as visits,
    count(*) filter (where name = 'start') as started,
    count(*) filter (where name = 'win') as won,
    count(*) filter (where name = 'lose') as lost,
    count(*) filter (where name = 'ad') as ads_begun,
    count(*) filter (where name = 'next') as played_on
from diary group by level order by level;

-- which lines make people play on
create view lines with (security_invoker = true) as
select level, line,
    count(*) filter (where name in ('win', 'lose')) as shown,
    count(*) filter (where name = 'next') as played_on,
    round(100.0 * count(*) filter (where name = 'next') / nullif(count(*) filter (where name in ('win', 'lose')), 0)) as percent
from diary where line is not null group by level, line order by level, percent desc;

revoke all on levels, lines from anon, authenticated;
