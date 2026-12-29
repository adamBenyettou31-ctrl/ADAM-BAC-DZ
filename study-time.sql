create table if not exists public.study_time (
  user_id uuid not null references auth.users(id) on delete cascade,
  day date not null,
  subject text not null,
  seconds int not null default 0 check (seconds >= 0),
  primary key (user_id, day, subject)
);
alter table public.study_time enable row level security;
drop policy if exists "own study time" on public.study_time;
create policy "own study time" on public.study_time for all to authenticated
using (auth.uid() = user_id) with check (auth.uid() = user_id);
