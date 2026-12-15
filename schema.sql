-- Supabase SQL Editor에서 실행하세요. 공개 조회·등록·수정, 삭제 불가.
-- 로그인 없이 모든 방문자가 등록/수정할 수 있는 RRD의 MVP 정책입니다.
begin;
create table if not exists public.programs (
  id uuid primary key default gen_random_uuid(),
  title text not null check (length(btrim(title)) between 1 and 120),
  activity_date text not null check (length(btrim(activity_date)) between 1 and 200),
  application_start date not null,
  -- 현지 시각을 입력한 그대로 보존합니다. 브라우저 시간대로 변환하지 않습니다.
  application_deadline timestamp without time zone not null,
  application_url text not null check (length(application_url) <= 2048 and application_url ~* '^https?://[^[:space:]]+$'),
  constraint valid_application_period check (application_deadline >= application_start::timestamp)
);
alter table public.programs enable row level security;
revoke all on public.programs from anon, authenticated;
grant select, insert on public.programs to anon, authenticated;
grant update (title, activity_date, application_start, application_deadline, application_url) on public.programs to anon, authenticated;
drop policy if exists "programs_public_read" on public.programs;
create policy "programs_public_read" on public.programs for select to anon, authenticated using (true);
drop policy if exists "programs_public_insert" on public.programs;
create policy "programs_public_insert" on public.programs for insert to anon, authenticated with check (true);
drop policy if exists "programs_public_update" on public.programs;
create policy "programs_public_update" on public.programs for update to anon, authenticated using (true) with check (true);
commit;
