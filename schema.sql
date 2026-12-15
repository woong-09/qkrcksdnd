begin;
create table if not exists public.programs (
 id uuid primary key default gen_random_uuid(),
 title text not null check (length(btrim(title)) between 1 and 120),
 activity_date text not null check (length(btrim(activity_date)) between 1 and 200),
 application_start date not null,
 application_deadline timestamp without time zone not null,
 application_url text check (application_url is null or (length(application_url)<=2048 and application_url ~* '^https?://[^[:space:]]+$')),
 application_method text not null default '' check (length(application_method)<=500),
 subjects text[] not null default '{}' check (subjects <@ array['국어','수학','영어','과학','사회','정보','예체능','진로']::text[] and cardinality(subjects)<=8 and array_position(subjects,null) is null),
 grades integer[] not null default '{1,2,3}' check (grades <@ array[1,2,3] and cardinality(grades) between 1 and 3 and array_position(grades,null) is null),
 activity_start date, activity_end date,
 activity_time text not null default '' check (length(activity_time)<=120),
 is_example boolean not null default false,
 constraint valid_application_period check (application_deadline>=application_start::timestamp),
 constraint programs_activity_period check ((activity_start is null and activity_end is null) or (activity_start is not null and activity_end is not null and activity_end>=activity_start)),
 constraint programs_application_instructions check (application_url is not null or length(btrim(application_method))>0)
);
alter table public.programs enable row level security;
revoke all on public.programs from anon,authenticated;
grant select,insert on public.programs to anon,authenticated;
grant update(title,activity_date,application_start,application_deadline,application_url,application_method,subjects,grades,activity_start,activity_end,activity_time,is_example) on public.programs to anon,authenticated;
drop policy if exists programs_public_read on public.programs;
create policy programs_public_read on public.programs for select to anon,authenticated using(true);
drop policy if exists programs_public_insert on public.programs;
create policy programs_public_insert on public.programs for insert to anon,authenticated with check(true);
drop policy if exists programs_public_update on public.programs;
create policy programs_public_update on public.programs for update to anon,authenticated using(true) with check(true);
commit;
