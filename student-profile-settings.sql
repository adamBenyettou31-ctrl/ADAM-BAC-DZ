-- ADAM BAC DZ: إصلاح صلاحيات وحفظ ملف التلميذ
-- شغّل هذا الملف مرة واحدة في Supabase > SQL Editor.

alter table public.profiles
  add column if not exists first_name text,
  add column if not exists last_name text;

-- صلاحيات الجدول للمستخدم المسجل (مع استمرار تقييد الصف بسياسات RLS أدناه).
grant usage on schema public to authenticated;
grant select, insert, update on table public.profiles to authenticated;

-- صلاحيات قراءة/إنشاء/تعديل صف التلميذ الخاص به فقط.
alter table public.profiles enable row level security;

drop policy if exists "Students read own profile settings" on public.profiles;
create policy "Students read own profile settings" on public.profiles
for select to authenticated
using (id = auth.uid());

drop policy if exists "Students insert own profile settings" on public.profiles;
create policy "Students insert own profile settings" on public.profiles
for insert to authenticated
with check (id = auth.uid());

drop policy if exists "Students update own profile settings" on public.profiles;
create policy "Students update own profile settings" on public.profiles
for update to authenticated
using (id = auth.uid())
with check (id = auth.uid());

-- مزامنة الاسم واللقب للحسابات القديمة عند وجود full_name.
update public.profiles
set first_name = coalesce(first_name, split_part(full_name, ' ', 1)),
    last_name = coalesce(last_name, nullif(trim(regexp_replace(full_name, '^\S+\s*', '')), ''))
where first_name is null or last_name is null;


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
