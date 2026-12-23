-- Run once in Supabase > SQL Editor, after supabase-rounds.sql: there are four levels now.

alter table diary drop constraint diary_level_check;
alter table diary add constraint diary_level_check check (level between 1 and 4);

alter table rounds drop constraint rounds_level_check;
alter table rounds add constraint rounds_level_check check (level between 1 and 4);

-- champions: who beat the last level, which was level 3 until the first round on level 4
create or replace view days with (security_invoker = true) as
select (at at time zone 'Asia/Ho_Chi_Minh')::date as day,
    count(distinct player) as players,
    count(*) filter (where name = 'visit') as visits,
    count(*) filter (where name = 'start') as rounds,
    count(*) filter (where name = 'ad') as ad_clicks,
    count(*) filter (where name = 'watched') as ads_watched,
    count(distinct player) filter (where name = 'win' and level =
        case when at < (select min(at) from diary where level = 4) is not false then 3 else 4 end) as champions
from diary group by 1 order by 1 desc;
