-- Pretty Please · 0900 · accounts at sign-up, roles, role switching, student verification

-- Sign-up metadata (set by the app's sign-up form) may carry:
--   first_name, last_name, roles: ["customer"|"technician"], adult_confirmed, terms_accepted
-- Metadata is user-controlled, so only the two self-service roles are honored.
create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
  v_roles text[];
begin
  insert into public.users (id, email, first_name, last_name, email_verified_at, adult_confirmed_at, terms_accepted_at)
  values (
    new.id,
    new.email,
    left(coalesce(meta ->> 'first_name', meta ->> 'given_name', split_part(meta ->> 'full_name', ' ', 1), split_part(meta ->> 'name', ' ', 1), ''), 60),
    left(coalesce(meta ->> 'last_name', meta ->> 'family_name',
                  nullif(substr(meta ->> 'full_name', strpos(meta ->> 'full_name', ' ') + 1), meta ->> 'full_name'), ''), 60),
    new.email_confirmed_at,
    case when (meta ->> 'adult_confirmed')::boolean then now() end,
    case when (meta ->> 'terms_accepted')::boolean then now() end
  );

  select array_agg(distinct r) into v_roles
    from jsonb_array_elements_text(case when jsonb_typeof(meta -> 'roles') = 'array' then meta -> 'roles' else '[]'::jsonb end) r
   where r in ('customer', 'technician');

  if v_roles is not null then
    perform private.grant_self_roles(new.id, v_roles);
  end if;
  return new;
end;
$$;

-- Shared by sign-up and onboarding: give a user customer/technician roles,
-- create the customer profile, and land them on the right side of the app.
create or replace function private.grant_self_roles(p_user uuid, p_roles text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  insert into public.user_roles (user_id, role)
  select p_user, r::public.app_role from unnest(p_roles) r
   where r in ('customer', 'technician')
  on conflict do nothing;

  if 'customer' = any (p_roles) then
    insert into public.customer_profiles (user_id) values (p_user) on conflict do nothing;
  end if;

  -- Technician-only accounts start on the Pro side; everyone else on Explore.
  update public.users
     set active_role = case when p_roles = array['technician'] then 'technician'::public.active_role else active_role end
   where id = p_user
     and not exists (select 1 from public.user_roles where user_id = p_user and role = 'customer');
end;
$$;
revoke all on function private.grant_self_roles(uuid, text[]) from public, anon, authenticated;

-- Called by onboarding (OAuth sign-ups) and "add a role" in settings.
create or replace function public.add_my_roles(p_roles text[])
returns void
language plpgsql
security definer
set search_path = public
as $$
begin
  if auth.uid() is null then
    raise exception 'Sign in first' using errcode = '42501';
  end if;
  if exists (select 1 from unnest(p_roles) r where r not in ('customer', 'technician')) then
    raise exception 'Only customer and technician roles can be added' using errcode = '42501';
  end if;
  perform private.grant_self_roles(auth.uid(), p_roles);
end;
$$;

-- Users may only switch into a role they hold (acceptance test C).
create or replace function public.protect_user_columns()
returns trigger
language plpgsql
as $$
begin
  if new.active_role is distinct from old.active_role
     and not exists (select 1 from public.user_roles where user_id = new.id and role::text = new.active_role::text) then
    raise exception 'You don''t have the % role yet', new.active_role using errcode = '42501';
  end if;
  if public.is_privileged() then
    return new;
  end if;
  if new.id is distinct from old.id
     or new.email is distinct from old.email
     or new.email_verified_at is distinct from old.email_verified_at
     or new.deleted_at is distinct from old.deleted_at then
    raise exception 'These account fields can only be changed by the system' using errcode = '42501';
  end if;
  -- Age and terms confirmations can be given but never taken back or back-dated.
  if (old.adult_confirmed_at is not null and new.adult_confirmed_at is distinct from old.adult_confirmed_at)
     or (old.terms_accepted_at is not null and new.terms_accepted_at is distinct from old.terms_accepted_at) then
    raise exception 'Confirmations cannot be changed' using errcode = '42501';
  end if;
  if old.adult_confirmed_at is null and new.adult_confirmed_at is not null then
    new.adult_confirmed_at := now();
  end if;
  if old.terms_accepted_at is null and new.terms_accepted_at is not null then
    new.terms_accepted_at := now();
  end if;
  return new;
end;
$$;

-- Student Verified: the account's own email is verified and on the college's domain.
-- (A separate college address for people who sign up with personal email comes with
-- transactional email in milestone 11.)
create or replace function private.sync_student_verification()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_domain text := lower(split_part(new.email, '@', 2));
begin
  if new.email_verified_at is not null and new.college_id is not null
     and exists (select 1 from public.colleges c
                  where c.id = new.college_id
                    and (v_domain = any (c.email_domains)
                         or exists (select 1 from unnest(c.email_domains) d where v_domain like '%.' || d))) then
    insert into public.student_verifications (user_id, college_id, email)
    values (new.id, new.college_id, new.email)
    on conflict do nothing;
  end if;
  return new;
end;
$$;

create trigger users_student_verification
  after insert or update of email_verified_at, college_id, email on public.users
  for each row execute function private.sync_student_verification();

-- Starting a technician application during onboarding: a draft profile.
create or replace function public.start_technician_draft(p_display_name text, p_business_name text default null)
returns uuid
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_id uuid;
begin
  select id into v_id from public.technician_profiles where user_id = auth.uid();
  if v_id is not null then
    update public.technician_profiles
       set display_name = p_display_name, business_name = nullif(trim(p_business_name), '')
     where id = v_id;
    return v_id;
  end if;
  insert into public.technician_profiles (user_id, display_name, business_name, college_id)
  values (auth.uid(), p_display_name, nullif(trim(p_business_name), ''),
          (select college_id from public.users where id = auth.uid()))
  returning id into v_id;
  return v_id;
end;
$$;
