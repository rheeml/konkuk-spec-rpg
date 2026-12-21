-- ============================================================================
-- 쿠준히 (건국대 스펙 육성 RPG) — Supabase Auth + PostgreSQL + RLS Schema
-- 아이디 + 비밀번호 + 닉네임 회원가입 (내부 가상 이메일 매핑, OAuth 불필요)
--
-- [Supabase Dashboard 필수 설정]
-- 1. Authentication -> Providers -> Email -> "Confirm email" 끄기 (OFF)
--    (이메일 인증 없이 회원가입 즉시 로그인 완료)
-- 2. (선택) 비밀번호 4자 이상 허용 시:
--    Authentication -> Settings -> Minimum password length -> 4
-- ============================================================================

-- 1) 유저 프로필 테이블 (아이디 중복 방지 + 닉네임)
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  username text unique not null check (username ~ '^[a-z0-9]{3,20}$'),
  nickname text not null check (char_length(nickname) between 1 and 20),
  created_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

drop policy if exists "Users can view own profile" on public.profiles;
create policy "Users can view own profile"
  on public.profiles for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can update own profile" on public.profiles;
create policy "Users can update own profile"
  on public.profiles for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

-- 2) 회원가입 시 auth.users -> public.profiles 자동 생성 트리거
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.profiles (user_id, username, nickname)
  values (
    new.id,
    lower(new.raw_user_meta_data ->> 'username'),
    coalesce(nullif(trim(new.raw_user_meta_data ->> 'nickname'), ''), lower(new.raw_user_meta_data ->> 'username'))
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute function public.handle_new_user();

-- 3) 비로그인(anon) 상태에서도 안전하게 아이디 중복 확인만 수행하는 RPC
create or replace function public.is_username_available(p_username text)
returns boolean
language sql
security definer
set search_path = public
as $$
  select not exists (
    select 1 from public.profiles where username = lower(trim(p_username))
  );
$$;

grant execute on function public.is_username_available(text) to anon, authenticated;

-- 4) 유저별 앱 전체 상태 영구 저장 테이블 (user_id 기준 1:1)
create table if not exists public.user_app_states (
  user_id uuid primary key references auth.users(id) on delete cascade,
  state_json jsonb not null default '{}'::jsonb,
  updated_at timestamptz not null default now()
);

create or replace function public.handle_user_app_states_updated_at()
returns trigger
language plpgsql
as $$
begin
  new.updated_at = now();
  return new;
end;
$$;

drop trigger if exists on_user_app_states_updated on public.user_app_states;
create trigger on_user_app_states_updated
  before update on public.user_app_states
  for each row execute function public.handle_user_app_states_updated_at();

alter table public.user_app_states enable row level security;

drop policy if exists "Users can view own state" on public.user_app_states;
create policy "Users can view own state"
  on public.user_app_states for select to authenticated
  using ((select auth.uid()) = user_id);

drop policy if exists "Users can insert own state" on public.user_app_states;
create policy "Users can insert own state"
  on public.user_app_states for insert to authenticated
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can update own state" on public.user_app_states;
create policy "Users can update own state"
  on public.user_app_states for update to authenticated
  using ((select auth.uid()) = user_id)
  with check ((select auth.uid()) = user_id);

drop policy if exists "Users can delete own state" on public.user_app_states;
create policy "Users can delete own state"
  on public.user_app_states for delete to authenticated
  using ((select auth.uid()) = user_id);

-- 5) 건국대 통합 공지사항 테이블 ((source, source_id) 유니크 키로 중복 방지)
create table if not exists public.notices (
  id bigserial primary key,
  source text not null,
  source_id text not null,
  category text not null,
  title text not null,
  summary_lines jsonb not null default '[]'::jsonb,
  url text not null,
  published_at text,
  created_at timestamptz not null default now(),
  unique (source, source_id)
);

create index if not exists idx_notices_published_desc
  on public.notices (published_at desc nulls last, created_at desc);

create index if not exists idx_notices_category
  on public.notices (category);

alter table public.notices enable row level security;

drop policy if exists "Anyone can read notices" on public.notices;
create policy "Anyone can read notices"
  on public.notices for select to anon, authenticated
  using (true);
