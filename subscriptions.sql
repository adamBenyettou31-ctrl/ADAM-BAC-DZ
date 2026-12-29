create table if not exists public.subscriptions (
  user_id uuid primary key references auth.users(id) on delete cascade,
  expires_at timestamptz not null
);
create table if not exists public.payments (
  checkout_id text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  days int not null,
  created_at timestamptz not null default now()
);
alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;
drop policy if exists "read own subscription" on public.subscriptions;
create policy "read own subscription" on public.subscriptions for select to authenticated using (auth.uid() = user_id);

create or replace function public.apply_payment(cid text, uid uuid, d int) returns void
language plpgsql security definer set search_path = '' as $$
begin
  insert into public.payments(checkout_id, user_id, days) values (cid, uid, d) on conflict do nothing;
  if not found then return; end if;
  insert into public.subscriptions as s(user_id, expires_at) values (uid, now() + make_interval(days => d))
  on conflict (user_id) do update set expires_at = greatest(s.expires_at, now()) + make_interval(days => d);
end $$;
revoke execute on function public.apply_payment(text, uuid, int) from public, anon, authenticated;
grant execute on function public.apply_payment(text, uuid, int) to service_role;
