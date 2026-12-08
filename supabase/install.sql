-- 青览。请在目标 Supabase 项目中新建 SQL 查询，完整运行一次。
-- 同时适用于空库和原版数据库。安装时不删除或导入任何档案。
begin;
-- Private, account-owned records. Deployment never truncates or seeds these tables.
create table if not exists public.qinglan_profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  profile jsonb not null,
  revision bigint not null check (revision >= 1),
  updated_at timestamptz not null default now()
);

create table if not exists public.qinglan_profile_versions (
  user_id uuid not null references auth.users(id) on delete cascade,
  revision bigint not null check (revision >= 1),
  profile jsonb not null,
  updated_at timestamptz not null,
  primary key (user_id, revision)
);

alter table public.qinglan_profiles enable row level security;
alter table public.qinglan_profile_versions enable row level security;
grant usage on schema public to authenticated;
revoke all on public.qinglan_profiles, public.qinglan_profile_versions from public, anon, authenticated;
grant select on public.qinglan_profiles, public.qinglan_profile_versions to authenticated;

do $policies$
begin
  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'qinglan_profiles' and policyname <> 'own_profile_read') then
    raise exception 'Review unexpected access policies on public.qinglan_profiles before installing';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'qinglan_profiles' and policyname = 'own_profile_read') then
    create policy own_profile_read on public.qinglan_profiles for select to authenticated using (user_id = (select auth.uid()));
  else
    alter policy own_profile_read on public.qinglan_profiles to authenticated using (user_id = (select auth.uid()));
  end if;

  if exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'qinglan_profile_versions' and policyname <> 'own_versions_read') then
    raise exception 'Review unexpected access policies on public.qinglan_profile_versions before installing';
  end if;
  if not exists (select 1 from pg_policies where schemaname = 'public' and tablename = 'qinglan_profile_versions' and policyname = 'own_versions_read') then
    create policy own_versions_read on public.qinglan_profile_versions for select to authenticated using (user_id = (select auth.uid()));
  else
    alter policy own_versions_read on public.qinglan_profile_versions to authenticated using (user_id = (select auth.uid()));
  end if;
end;
$policies$;

create or replace function public.qinglan_save_profile(p_profile jsonb, p_expected_revision bigint, p_expected_user_id uuid)
returns jsonb
language plpgsql
security definer
set search_path = ''
as $$
declare
  owner_id uuid := auth.uid();
  current_row public.qinglan_profiles%rowtype;
  numeric_keys text[] := array['cash','income','expense','monthlyDebt','priorityDebt','nearTerm','emergencyMonths','maxLoss','goldGrams','goldCost','goldPrice','goldBudget','fundUnits','fundCost','fundPrice'];
  allowed_keys text[] := numeric_keys || array['mode','risk','useGoldQuote','useFundNav','savedAt','filledFields','positions'];
  entry jsonb;
  ticker text;
  domestic boolean;
  seen text[] := '{}';
  field text;
  amount numeric;
  next_revision bigint;
  save_time timestamptz := clock_timestamp();
begin
  if owner_id is null or p_expected_user_id is distinct from owner_id then raise exception using errcode = 'QF401', message = 'Sign in required or account changed'; end if;
  if p_expected_revision is null or p_expected_revision < 0 then raise exception using errcode = 'QF422', message = 'Invalid revision'; end if;
  if p_profile is null or jsonb_typeof(p_profile) <> 'object' or octet_length((p_profile - 'positions')::text) > 16384 or octet_length((p_profile -> 'positions')::text) > 131072 then
    raise exception using errcode = 'QF422', message = 'Invalid profile';
  end if;
  if exists (select 1 from jsonb_object_keys(p_profile) as k where not (k = any(allowed_keys)))
    or (p_profile ->> 'mode') is distinct from 'personal'
    or not coalesce((p_profile ->> 'risk') = any(array['steady','balanced','growth']), false)
    or jsonb_typeof(p_profile -> 'useGoldQuote') is distinct from 'boolean'
    or jsonb_typeof(p_profile -> 'useFundNav') is distinct from 'boolean' then
    raise exception using errcode = 'QF422', message = 'Invalid fields';
  end if;
  foreach field in array numeric_keys loop
    if jsonb_typeof(p_profile -> field) is distinct from 'number' then raise exception using errcode = 'QF422', message = 'Invalid number'; end if;
    amount := (p_profile ->> field)::numeric;
    if amount < 0 or amount > 100000000000 then raise exception using errcode = 'QF422', message = 'Number out of range'; end if;
    if field = 'emergencyMonths' and (amount > 24 or amount <> trunc(amount)) then raise exception using errcode = 'QF422', message = 'Invalid emergency months'; end if;
  end loop;
  if p_profile ? 'filledFields' then
    if jsonb_typeof(p_profile -> 'filledFields') <> 'array' then raise exception using errcode = 'QF422', message = 'Invalid filled fields'; end if;
    if exists (select 1 from jsonb_array_elements(p_profile -> 'filledFields') f where jsonb_typeof(f) <> 'string' or not ((f #>> '{}') = any(numeric_keys))) then
      raise exception using errcode = 'QF422', message = 'Invalid filled fields';
    end if;
  end if;
  if p_profile ? 'savedAt' and (jsonb_typeof(p_profile -> 'savedAt') <> 'string' or length(p_profile ->> 'savedAt') > 40) then
    raise exception using errcode = 'QF422', message = 'Invalid saved time';
  end if;

  if p_profile ? 'positions' then
    if jsonb_typeof(p_profile -> 'positions') <> 'array' then
      raise exception using errcode = 'QF422', message = 'Invalid positions';
    end if;
    if jsonb_array_length(p_profile -> 'positions') > 200 then
      raise exception using errcode = 'QF422', message = 'Too many positions';
    end if;
    for entry in select value from jsonb_array_elements(p_profile -> 'positions') loop
      if jsonb_typeof(entry) <> 'object' then
        raise exception using errcode = 'QF422', message = 'Invalid position';
      end if;
      ticker := entry ->> 'symbol';
      domestic := ticker ~ '^(sh|sz|bj|fund)[0-9]{6}$';
      if entry - array['symbol','name','kind','currency','units','cost','bucket','manualPrice'] <> '{}'::jsonb
        or jsonb_typeof(entry -> 'symbol') is distinct from 'string'
        or ticker = any(seen)
        or not (domestic or ticker ~ '^[A-Z][A-Z0-9.-]{0,19}$')
        or (entry ->> 'currency') is distinct from (case when domestic then 'CNY' else 'USD' end)
        or jsonb_typeof(entry -> 'name') is distinct from 'string'
        or length(btrim(entry ->> 'name')) not between 1 and 80
        or (entry ->> 'name') ~ '[[:cntrl:]]'
        or not coalesce((entry ->> 'kind') in ('stock','etf','fund','index'), false)
        or ((entry ->> 'kind') = 'fund') <> (left(ticker, 4) = 'fund')
        or not coalesce((entry ->> 'bucket') in ('equity','gold','stable'), false) then
        raise exception using errcode = 'QF422', message = 'Invalid position identity';
      end if;
      seen := array_append(seen, ticker);
      foreach field in array array['units','cost','manualPrice'] loop
        if field <> 'units' and entry -> field = 'null'::jsonb then continue; end if;
        if jsonb_typeof(entry -> field) is distinct from 'number' then
          raise exception using errcode = 'QF422', message = 'Invalid position amount';
        end if;
        amount := (entry ->> field)::numeric;
        if amount < 0 or amount > 100000000000
          or (field = 'manualPrice' and amount = 0)
          or (field = 'units' and amount > 0 and (entry ->> 'kind' = 'index' or ticker = 'fund019442')) then
          raise exception using errcode = 'QF422', message = 'Position amount out of range';
        end if;
      end loop;
    end loop;
  end if;

  -- Serialize both first saves and updates for this account, including concurrent devices.
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended(owner_id::text, 0));
  select * into current_row from public.qinglan_profiles where user_id = owner_id for update;
  if coalesce(current_row.revision, 0) <> p_expected_revision then
    raise exception using errcode = 'QF409', message = 'Profile changed on another device';
  end if;
  -- Older web and WeChat clients omit this key. Only an explicit [] clears the list.
  if not (p_profile ? 'positions') and current_row.profile ? 'positions' then
    p_profile := jsonb_set(p_profile, '{positions}', current_row.profile -> 'positions');
  end if;
  next_revision := coalesce(current_row.revision, 0) + 1;
  insert into public.qinglan_profiles(user_id, profile, revision, updated_at) values (owner_id, p_profile, next_revision, save_time)
    on conflict (user_id) do update set profile = excluded.profile, revision = excluded.revision, updated_at = excluded.updated_at;
  insert into public.qinglan_profile_versions(user_id, revision, profile, updated_at) values (owner_id, next_revision, p_profile, save_time);
  delete from public.qinglan_profile_versions where user_id = owner_id and revision <= next_revision - 20;
  return jsonb_build_object('profile', p_profile, 'revision', next_revision, 'updated_at', save_time);
end;
$$;

revoke all on function public.qinglan_save_profile(jsonb, bigint, uuid) from public, anon;
grant execute on function public.qinglan_save_profile(jsonb, bigint, uuid) to authenticated;


notify pgrst, 'reload schema';
commit;

-- Both flags should be true. No personal data is returned.
select 'qinglan_ready' as status,
  (select bool_and(relrowsecurity) and count(*) = 2 from pg_class
    where oid in ('public.qinglan_profiles'::regclass, 'public.qinglan_profile_versions'::regclass)) as account_isolation,
  position('positions' in pg_get_functiondef('public.qinglan_save_profile(jsonb,bigint,uuid)'::regprocedure)) > 0 as positions_enabled;
