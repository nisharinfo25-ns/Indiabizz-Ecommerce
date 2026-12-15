-- 0008_auth_username_login.sql
-- Adds optional username/login ID for private seller login and a secure resolver.

alter table public.profiles
  add column if not exists username text;

create unique index if not exists idx_profiles_username_lower
  on public.profiles (lower(username))
  where username is not null;

-- Resolve a login identifier (email or username) to an email address.
-- Security definer so it can look up profiles without exposing them publicly.
-- Returns null when not found. Caller must still authenticate with password and
-- must not reveal whether identifier exists.
create or replace function public.resolve_login_identifier(p_identifier text)
returns text
language plpgsql
security definer
set search_path = public
as $$
declare
  v_identifier text := trim(coalesce(p_identifier, ''));
  v_email text;
begin
  if v_identifier = '' then
    return null;
  end if;

  if position('@' in v_identifier) > 0 then
    select p.email into v_email
    from public.profiles p
    where lower(p.email) = lower(v_identifier)
      and p.is_active = true
    limit 1;
    return v_email;
  end if;

  select p.email into v_email
  from public.profiles p
  where lower(p.username) = lower(v_identifier)
    and p.is_active = true
  limit 1;
  return v_email;
end;
$$;

revoke all on function public.resolve_login_identifier(text) from public;
grant execute on function public.resolve_login_identifier(text) to anon, authenticated;
