-- ADAM BAC DZ: شغّل هذا الملف في Supabase SQL Editor.
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  full_name text not null check (char_length(full_name) between 2 and 80),
  branch text not null default 'غير محدد',
  created_at timestamptz not null default now()
);

alter table public.profiles
  add column if not exists first_name text,
  add column if not exists last_name text;

alter table public.profiles enable row level security;
grant usage on schema public to authenticated;
grant select, insert, update on table public.profiles to authenticated;

drop policy if exists "Students can read their own profile" on public.profiles;
create policy "Students can read their own profile"
on public.profiles for select to authenticated using (auth.uid() = id);

drop policy if exists "Students can insert their own profile" on public.profiles;
create policy "Students can insert their own profile"
on public.profiles for insert to authenticated with check (auth.uid() = id);

drop policy if exists "Students can update their own profile" on public.profiles;
create policy "Students can update their own profile"
on public.profiles for update to authenticated
using (auth.uid() = id) with check (auth.uid() = id);

-- إصلاح إنشاء الحسابات: لا تسمح لأخطاء إنشاء صف profiles بإلغاء إنشاء مستخدم Auth.
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = pg_catalog, public
as $function$
declare
  v_full_name text;
  v_branch text;
begin
  v_full_name := coalesce(
    nullif(btrim(coalesce(new.raw_user_meta_data ->> 'full_name', '')), ''),
    nullif(btrim(coalesce(new.raw_user_meta_data ->> 'name', '')), ''),
    nullif(split_part(coalesce(new.email, ''), '@', 1), ''),
    'طالب'
  );
  v_full_name := left(v_full_name, 80);
  if char_length(v_full_name) < 2 then v_full_name := 'طالب'; end if;
  v_branch := coalesce(
    nullif(btrim(coalesce(new.raw_user_meta_data ->> 'branch', '')), ''),
    'غير محدد'
  );

  begin
    insert into public.profiles as p (id, full_name, first_name, last_name, branch)
    values (
      new.id,
      v_full_name,
      nullif(btrim(coalesce(new.raw_user_meta_data ->> 'first_name', '')), ''),
      nullif(btrim(coalesce(new.raw_user_meta_data ->> 'last_name', '')), ''),
      v_branch
    )
    on conflict (id) do update
      set full_name = excluded.full_name,
          first_name = coalesce(excluded.first_name, p.first_name),
          last_name = coalesce(excluded.last_name, p.last_name),
          branch = excluded.branch;
  exception when others then
    -- لا نفشل عملية إنشاء حساب Auth بسبب مشكلة مستقلة في جدول الملف الشخصي.
    raise warning 'ADAM BAC DZ profile creation skipped for user %: %', new.id, SQLERRM;
  end;

  return new;
end;
$function$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
after insert on auth.users
for each row execute function public.handle_new_user();

-- جدول تقدم التلميذ في التمارين (شغّل هذا الجزء إن لم يكن الجدول موجوداً)
create table if not exists public.student_progress (
  user_id uuid not null references auth.users(id) on delete cascade,
  subject text not null,
  score int not null default 0,
  total int not null default 0,
  answered int not null default 0,
  attempts int not null default 1,
  updated_at timestamptz not null default now(),
  primary key (user_id, subject)
);
alter table public.student_progress enable row level security;
drop policy if exists "Students manage their own progress" on public.student_progress;
create policy "Students manage their own progress"
on public.student_progress for all
to authenticated using (auth.uid() = user_id)
with check (auth.uid() = user_id);
