-- ADAM BAC DZ — Email/password accounts + one free 7-day trial per email.
-- Run once in Supabase SQL Editor as project owner.
-- This ledger intentionally has no cascading FK so deleting an Auth user
-- cannot make the same email eligible for another free trial.

create extension if not exists pgcrypto with schema extensions;

create table if not exists public.student_trial_claims (
  email_hash text primary key check (length(email_hash) = 64),
  user_id uuid not null,
  claimed_at timestamptz not null default now(),
  trial_expires_at timestamptz
);

alter table public.student_trial_claims enable row level security;
revoke all on public.student_trial_claims from anon, authenticated;

create or replace function public.claim_student_trial()
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  v_user uuid := (select auth.uid());
  v_email text := lower(btrim(coalesce((select auth.jwt())->>'email', '')));
  v_hash text;
  v_existing public.student_trial_claims%rowtype;
  v_sub public.subscriptions%rowtype;
  v_expiry timestamptz;
begin
  if v_user is null or v_email = '' or position('@' in v_email) < 2 then
    raise exception 'يجب تسجيل الدخول ببريد إلكتروني صالح.';
  end if;

  v_hash := encode(extensions.digest(convert_to(v_email, 'UTF8'), 'sha256'), 'hex');

  select * into v_existing
  from public.student_trial_claims
  where email_hash = v_hash;

  if found then
    if v_existing.user_id = v_user then
      return jsonb_build_object('granted', false, 'reason', 'already_claimed', 'expires_at', v_existing.trial_expires_at);
    end if;
    return jsonb_build_object('granted', false, 'reason', 'email_already_used');
  end if;

  -- Accounts that already had a paid/trial subscription must not receive a new trial
  -- when an old anonymous account is converted to email/password.
  select * into v_sub from public.subscriptions where user_id = v_user;
  if found then
    insert into public.student_trial_claims(email_hash, user_id, trial_expires_at)
    values (v_hash, v_user, null)
    on conflict (email_hash) do nothing;
    return jsonb_build_object('granted', false, 'reason', 'existing_subscription', 'expires_at', v_sub.expires_at);
  end if;

  insert into public.student_trial_claims(email_hash, user_id, trial_expires_at)
  values (v_hash, v_user, now() + interval '7 days')
  on conflict (email_hash) do nothing;

  if not found then
    return jsonb_build_object('granted', false, 'reason', 'email_already_used');
  end if;

  v_expiry := now() + interval '7 days';
  update public.student_trial_claims
    set trial_expires_at = v_expiry
    where email_hash = v_hash and user_id = v_user;

  insert into public.subscriptions(user_id, expires_at)
  values (v_user, v_expiry)
  on conflict (user_id) do nothing;

  return jsonb_build_object('granted', true, 'expires_at', v_expiry, 'duration_days', 7);
end;
$$;

revoke all on function public.claim_student_trial() from public, anon;
grant execute on function public.claim_student_trial() to authenticated;

-- Ensure the Auth user email is unique and verified only by the project Auth setting.
-- In Supabase Dashboard > Authentication > Providers > Email, turn OFF
-- "Confirm email". Do not disable password security or password hashing.


-- Cross-device mirror for existing local study tools.
create table if not exists public.student_state (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);
alter table public.student_state enable row level security;
revoke all on public.student_state from anon;
grant select, insert, update on public.student_state to authenticated;
drop policy if exists "Students read own state" on public.student_state;
create policy "Students read own state" on public.student_state
  for select to authenticated using ((select auth.uid()) = user_id);
drop policy if exists "Students insert own state" on public.student_state;
create policy "Students insert own state" on public.student_state
  for insert to authenticated with check ((select auth.uid()) = user_id);
drop policy if exists "Students update own state" on public.student_state;
create policy "Students update own state" on public.student_state
  for update to authenticated using ((select auth.uid()) = user_id) with check ((select auth.uid()) = user_id);
