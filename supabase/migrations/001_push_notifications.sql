-- ARAAP UB Web Push Notification System
-- Supabase PostgreSQL Migration
-- Run this SQL inside Supabase Dashboard -> SQL Editor

-- 1. Push subscriptions table
create table if not exists public.push_subscriptions (
  id text primary key, -- SHA-256 hex hash of endpoint (prevents duplicates)
  endpoint text not null unique,
  p256dh text not null,
  auth text not null,
  air_quality_enabled boolean not null default true,
  weather_enabled boolean not null default true,
  daily_enabled boolean not null default true,
  aqi_threshold integer not null default 151 check (aqi_threshold between 50 and 300),
  user_agent text,
  platform text,
  active boolean not null default true,
  last_error text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Keep updated_at current automatically
create or replace function public.set_push_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists trg_push_subscriptions_updated_at on public.push_subscriptions;
create trigger trg_push_subscriptions_updated_at
  before update on public.push_subscriptions
  for each row
  execute function public.set_push_updated_at();

create index if not exists idx_push_subscriptions_active
  on public.push_subscriptions (active)
  where active = true;

create index if not exists idx_push_subscriptions_air_quality
  on public.push_subscriptions (active, air_quality_enabled, aqi_threshold)
  where active = true and air_quality_enabled = true;

create index if not exists idx_push_subscriptions_weather
  on public.push_subscriptions (active, weather_enabled)
  where active = true and weather_enabled = true;

create index if not exists idx_push_subscriptions_daily
  on public.push_subscriptions (active, daily_enabled)
  where active = true and daily_enabled = true;

-- 2. Notification history & deduplication log
create table if not exists public.push_notification_logs (
  id bigserial primary key,
  notification_type text not null check (notification_type in ('air_quality', 'weather', 'daily', 'test')),
  dedupe_key text not null,
  title text not null,
  body text not null,
  sent_count integer not null default 0,
  removed_count integer not null default 0,
  failed_count integer not null default 0,
  sent_at timestamptz not null default now()
);

create index if not exists idx_push_notification_logs_dedupe
  on public.push_notification_logs (dedupe_key, sent_at desc);

create index if not exists idx_push_notification_logs_sent_at
  on public.push_notification_logs (sent_at desc);

-- 3. Persistent rate-limiting table for Vercel Serverless Functions
create table if not exists public.push_rate_limits (
  key text primary key,
  window_start timestamptz not null default now(),
  request_count integer not null default 1
);

-- Atomic rate limit check (returns true if allowed, false if rate-limited)
create or replace function public.check_push_rate_limit(
  p_key text,
  p_max_requests integer,
  p_window_seconds integer
)
returns boolean
language plpgsql
security definer
set search_path = public
as $$
declare
  v_now timestamptz := now();
  v_window_start timestamptz;
  v_count integer;
begin
  if p_max_requests <= 0 or p_window_seconds <= 0 then
    return false;
  end if;

  insert into public.push_rate_limits as rl (key, window_start, request_count)
  values (p_key, v_now, 1)
  on conflict (key) do update
    set
      window_start = case
        when rl.window_start + make_interval(secs => p_window_seconds) <= v_now then v_now
        else rl.window_start
      end,
      request_count = case
        when rl.window_start + make_interval(secs => p_window_seconds) <= v_now then 1
        else rl.request_count + 1
      end
  returning window_start, request_count into v_window_start, v_count;

  return v_count <= p_max_requests;
end;
$$;

-- 4. Row Level Security (strictly server-side service_role access only)
alter table public.push_subscriptions enable row level security;
alter table public.push_notification_logs enable row level security;
alter table public.push_rate_limits enable row level security;

-- Revoke direct access from public/anon/authenticated roles
revoke all on table public.push_subscriptions from public, anon, authenticated;
revoke all on table public.push_notification_logs from public, anon, authenticated;
revoke all on table public.push_rate_limits from public, anon, authenticated;
revoke execute on function public.check_push_rate_limit(text, integer, integer) from public, anon, authenticated;

grant all on table public.push_subscriptions to service_role;
grant all on table public.push_notification_logs to service_role;
grant all on table public.push_rate_limits to service_role;
grant execute on function public.check_push_rate_limit(text, integer, integer) to service_role;
