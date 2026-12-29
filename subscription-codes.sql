-- ADAM BAC DZ: إعداد نظام أكواد الاشتراك وتعيين حساب الإدارة.
-- هذا الملف مخصص لحساب الموقع ذي البريد: adam.benyettou31@icloud.com
-- شغّله مرة واحدة في Supabase > SQL Editor بصلاحية مالك المشروع.
-- يجب أن يكون البريد موجوداً مسبقاً في Authentication > Users (حساب تسجيل الدخول للموقع).

create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);

alter table public.subscriptions enable row level security;
grant select on public.subscriptions to authenticated;

do $$
begin
  if not exists (
    select 1 from pg_policies
    where schemaname = 'public'
      and tablename = 'subscriptions'
      and policyname = 'read own subscription'
  ) then
    create policy "read own subscription"
      on public.subscriptions
      for select to authenticated
      using (auth.uid() = user_id);
  end if;
end;
$$;

-- ADAM BAC DZ: نظام أكواد التفعيل أحادية الاستخدام.
-- شغّل هذا الملف مرة واحدة في Supabase SQL Editor بصلاحية مالك المشروع.

create table if not exists public.subscription_admins (
  user_id uuid primary key references auth.users(id) on delete cascade,
  created_at timestamptz not null default now()
);

create table if not exists public.subscription_codes (
  id uuid primary key default gen_random_uuid(),
  code_hash text not null unique check (length(code_hash) = 64),
  code_tail text not null check (length(code_tail) between 3 and 4),
  duration_days integer not null check (duration_days between 1 and 3650),
  created_by uuid not null references auth.users(id),
  created_at timestamptz not null default now(),
  redeem_before timestamptz,
  used_by uuid references auth.users(id) on delete set null,
  used_at timestamptz
);

alter table public.subscriptions
  add column if not exists activation_code_id uuid references public.subscription_codes(id),
  add column if not exists updated_at timestamptz not null default now();

alter table public.subscription_admins enable row level security;
alter table public.subscription_codes enable row level security;
revoke all on public.subscription_admins from anon, authenticated;
revoke all on public.subscription_codes from anon, authenticated;

create or replace function public.is_subscription_admin()
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select exists (
    select 1 from public.subscription_admins a
    where a.user_id = (select auth.uid())
  );
$$;

create or replace function public.admin_create_subscription_code(
  p_code_hash text,
  p_code_tail text,
  p_duration_days integer
)
returns uuid
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'يجب تسجيل الدخول أولاً.';
  end if;
  if not public.is_subscription_admin() then
    raise exception 'غير مصرح: هذه العملية للإدارة فقط.';
  end if;
  if p_code_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'صيغة بصمة الكود غير صحيحة.';
  end if;
  if p_duration_days < 1 or p_duration_days > 3650 then
    raise exception 'مدة الاشتراك غير صالحة.';
  end if;

  insert into public.subscription_codes(code_hash, code_tail, duration_days, created_by)
  values (lower(p_code_hash), right(p_code_tail, 4), p_duration_days, (select auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;

create or replace function public.admin_list_subscription_codes()
returns table (
  id uuid,
  code_tail text,
  duration_days integer,
  created_at timestamptz,
  redeem_before timestamptz,
  used_at timestamptz,
  used_email text
)
language plpgsql
security definer
set search_path = ''
as $$
begin
  if (select auth.uid()) is null or not public.is_subscription_admin() then
    raise exception 'غير مصرح: هذه العملية للإدارة فقط.';
  end if;
  return query
    select c.id, c.code_tail, c.duration_days, c.created_at, c.redeem_before, c.used_at, u.email::text
    from public.subscription_codes c
    left join auth.users u on u.id = c.used_by
    order by c.created_at desc;
end;
$$;

create or replace function public.redeem_subscription_code(p_code_hash text)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_code public.subscription_codes%rowtype;
  v_expiry timestamptz;
begin
  if v_user is null then
    raise exception 'يجب تسجيل الدخول لتفعيل الاشتراك.';
  end if;
  if p_code_hash !~ '^[a-f0-9]{64}$' then
    raise exception 'الكود غير صحيح.';
  end if;

  select * into v_code
  from public.subscription_codes
  where code_hash = lower(p_code_hash)
  for update;

  if not found then
    raise exception 'الكود غير صحيح أو غير موجود.';
  end if;
  if v_code.used_at is not null then
    raise exception 'هذا الكود مستخدم من قبل.';
  end if;
  if v_code.redeem_before is not null and v_code.redeem_before <= now() then
    raise exception 'انتهت صلاحية هذا الكود.';
  end if;

  update public.subscription_codes
  set used_by = v_user, used_at = now()
  where id = v_code.id and used_at is null;

  insert into public.subscriptions as s(user_id, expires_at, activation_code_id, updated_at)
  values (v_user, now() + make_interval(days => v_code.duration_days), v_code.id, now())
  on conflict (user_id) do update
    set expires_at = greatest(s.expires_at, now()) + make_interval(days => v_code.duration_days),
        activation_code_id = excluded.activation_code_id,
        updated_at = now()
  returning expires_at into v_expiry;

  return jsonb_build_object('success', true, 'expires_at', v_expiry, 'duration_days', v_code.duration_days);
end;
$$;

revoke all on function public.is_subscription_admin() from public, anon;
revoke all on function public.admin_create_subscription_code(text, text, integer) from public, anon;
revoke all on function public.admin_list_subscription_codes() from public, anon;
revoke all on function public.redeem_subscription_code(text) from public, anon;
grant execute on function public.is_subscription_admin() to authenticated;
grant execute on function public.admin_create_subscription_code(text, text, integer) to authenticated;
grant execute on function public.admin_list_subscription_codes() to authenticated;
grant execute on function public.redeem_subscription_code(text) to authenticated;

-- تعيين حساب ADAM BAC DZ كمسؤول لإنشاء أكواد التفعيل.
-- إذا لم يكن البريد مسجلاً في Authentication > Users فسيتوقف الملف برسالة واضحة.
do $$
declare
  v_admin_id uuid;
begin
  select id into v_admin_id
  from auth.users
  where lower(email) = lower('adam.benyettou31@icloud.com')
  order by created_at asc
  limit 1;

  if v_admin_id is null then
    raise exception 'لم نجد adam.benyettou31@icloud.com في Authentication > Users. سجّل الدخول إلى الموقع بهذا البريد أولاً، ثم أعد تشغيل هذا الملف.';
  end if;

  insert into public.subscription_admins(user_id)
  values (v_admin_id)
  on conflict (user_id) do nothing;
end;
$$;

-- تحقق من تسجيل حساب الإدارة:
select a.user_id, u.email
from public.subscription_admins a
join auth.users u on u.id = a.user_id
where lower(u.email) = lower('adam.benyettou31@icloud.com');
