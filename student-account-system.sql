-- ADAM BAC DZ: هوية الطالب الثابتة بالاسم واللقب ورقم الهاتف.
-- شغّل هذا الملف مرة واحدة في Supabase SQL Editor قبل نشر Edge Function.
-- يبدأ هذا النظام من الصفر كما طلب صاحب المنصة؛ لا يحذف جداول التقدم الحالية.

alter table public.profiles add column if not exists phone text;

-- رقم الهاتف هو المعرّف الفريد للحساب. لا نسمح بتكراره بين حسابين.
create unique index if not exists profiles_student_phone_unique
  on public.profiles (phone) where phone is not null and btrim(phone) <> '';

-- منع الطالب من تغيير الاسم/اللقب/الهاتف مباشرة من المتصفح بعد التسجيل.
-- عمليات Edge Function باستخدام service_role تستطيع تحديث البيانات عند إنشاء الحساب فقط.
create or replace function public.prevent_student_identity_change()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  if coalesce(auth.role(), '') = 'authenticated' and (
    new.first_name is distinct from old.first_name or
    new.last_name is distinct from old.last_name or
    new.phone is distinct from old.phone or
    new.full_name is distinct from old.full_name
  ) then
    raise exception 'بيانات الهوية ثابتة ولا يمكن تعديلها من حساب التلميذ.';
  end if;
  return new;
end;
$$;

drop trigger if exists protect_student_identity on public.profiles;
create trigger protect_student_identity
before update on public.profiles
for each row execute function public.prevent_student_identity_change();

-- جدول مرن لحفظ لقطات إضافية من تقدم الطالب لاحقاً، مع عزل كل حساب عن الآخر.
create table if not exists public.student_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.student_state enable row level security;
drop policy if exists "Students read own state" on public.student_state;
create policy "Students read own state" on public.student_state
  for select to authenticated using (auth.uid() = user_id);
drop policy if exists "Students insert own state" on public.student_state;
create policy "Students insert own state" on public.student_state
  for insert to authenticated with check (auth.uid() = user_id);
drop policy if exists "Students update own state" on public.student_state;
create policy "Students update own state" on public.student_state
  for update to authenticated using (auth.uid() = user_id) with check (auth.uid() = user_id);
grant select, insert, update on public.student_state to authenticated;

-- يفضّل تفعيل قيود RLS على جدول profiles (موجودة في supabase-setup.sql).
-- الأكواد تظل أحادية الاستخدام عبر redeem_subscription_code الموجود في subscription-codes.sql.


-- عرض اسم ورقم صاحب الكود في لوحة الإدارة بدلاً من البريد الداخلي التقني.
create or replace function public.admin_list_subscription_codes()
returns table (
  id uuid, code_tail text, duration_days integer, created_at timestamptz,
  redeem_before timestamptz, used_at timestamptz, used_email text
)
language plpgsql security definer set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_subscription_admin() then
    raise exception 'غير مصرح: هذه العملية للإدارة فقط.';
  end if;
  return query
    select c.id, c.code_tail, c.duration_days, c.created_at, c.redeem_before, c.used_at,
      case when p.id is not null then concat_ws(' — ', p.full_name, p.phone) else u.email::text end
    from public.subscription_codes c
    left join auth.users u on u.id = c.used_by
    left join public.profiles p on p.id = c.used_by
    order by c.created_at desc;
end;
$$;
revoke all on function public.admin_list_subscription_codes() from public, anon;
grant execute on function public.admin_list_subscription_codes() to authenticated;
