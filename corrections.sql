create table if not exists public.corrections (
  id bigint generated always as identity primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);
alter table public.corrections enable row level security; -- لا سياسات: الكتابة من الخادم فقط
