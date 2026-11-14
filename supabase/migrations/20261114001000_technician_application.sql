-- Pretty Please · 1000 · technician application: profile fields, slugs, weekly hours,
-- the submission checklist, and admin review of optional licenses.

alter table public.technician_profiles
  add column photo_path text,
  add column headline text check (char_length(headline) <= 60);

comment on column public.technician_profiles.headline is 'Primary specialty shown on cards, e.g. "Gel-X Nail Specialist".';

-- Public URL slugs ----------------------------------------------------------------------

create or replace function private.slugify(p text)
returns text
language sql
immutable
as $$
  select trim(both '-' from regexp_replace(lower(coalesce(p, '')), '[^a-z0-9]+', '-', 'g'));
$$;

-- New profiles get a readable, unique slug from their display name (e.g. "sophias-gel-x-nails",
-- then "sophias-gel-x-nails-2"). Owners can change it later; it stays unique.
create or replace function private.assign_technician_slug()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_base text;
  v_slug text;
  v_n integer := 1;
begin
  if new.slug is not null and new.slug <> '' then
    new.slug := private.slugify(new.slug);
    return new;
  end if;
  v_base := left(private.slugify(new.display_name), 50);
  if char_length(v_base) < 3 then
    v_base := 'pro-' || substr(replace(new.id::text, '-', ''), 1, 8);
  end if;
  v_slug := v_base;
  while exists (select 1 from public.technician_profiles where slug = v_slug and id <> new.id) loop
    v_n := v_n + 1;
    v_slug := v_base || '-' || v_n;
  end loop;
  new.slug := v_slug;
  return new;
end;
$$;

create trigger technician_profiles_slug before insert or update of slug, display_name on public.technician_profiles
  for each row when (new.slug is null or new.slug = '' or new.slug ~ '[^a-z0-9-]')
  execute function private.assign_technician_slug();

-- Weekly hours: several blocks per day allowed, never overlapping ---------------------------

alter table public.availability_rules
  add column minutes int4range generated always as (
    -- least/greatest keep a backwards block from erroring here, so the clearer
    -- "end after start" check reports it instead.
    int4range(
      least((extract(hour from start_time) * 60 + extract(minute from start_time))::int,
            (extract(hour from end_time) * 60 + extract(minute from end_time))::int),
      greatest((extract(hour from start_time) * 60 + extract(minute from start_time))::int,
               (extract(hour from end_time) * 60 + extract(minute from end_time))::int)
    )
  ) stored,
  add constraint availability_rules_no_overlap exclude using gist (
    technician_id extensions.gist_uuid_ops with =,
    weekday extensions.gist_int2_ops with =,
    minutes with &&
  );

-- Submission checklist ----------------------------------------------------------------------
-- Runs with the caller's rights, so people only ever see their own (or, for staff, any) profile.

create or replace function public.application_checklist(p_technician_id uuid)
returns jsonb
language sql
stable
security invoker
set search_path = public
as $$
  select jsonb_build_object(
    'photo',     tp.photo_path is not null,
    'about',     coalesce(char_length(trim(tp.bio)), 0) >= 30 and coalesce(trim(tp.headline), '') <> '',
    'services',  exists (select 1 from public.services s where s.technician_id = tp.id and s.is_active and s.archived_at is null),
    'portfolio', exists (select 1 from public.portfolio_items p join public.portfolio_images i on i.portfolio_item_id = p.id
                          where p.technician_id = tp.id),
    'areas',     exists (select 1 from public.service_locations l where l.technician_id = tp.id and l.is_active),
    'hours',     exists (select 1 from public.availability_rules a where a.technician_id = tp.id)
  )
  from public.technician_profiles tp
  where tp.id = p_technician_id;
$$;

create or replace function public.submit_technician_application()
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_tp public.technician_profiles;
  v_check jsonb;
  v_missing text[];
begin
  select * into v_tp from public.technician_profiles where user_id = auth.uid();
  if v_tp.id is null then
    raise exception 'Start your Pro profile first' using errcode = 'P0002';
  end if;
  if v_tp.approval_status not in ('draft', 'rejected') then
    raise exception 'Your application has already been submitted' using errcode = '55000';
  end if;
  v_check := public.application_checklist(v_tp.id);
  select array_agg(key order by key) into v_missing from jsonb_each(v_check) where value = 'false'::jsonb;
  if v_missing is not null then
    raise exception 'Finish these first: %', array_to_string(v_missing, ', ') using errcode = '23514';
  end if;
  update public.technician_profiles set approval_status = 'submitted' where id = v_tp.id;
end;
$$;

-- What the technician sees about their review: the latest status change and its reason.
create or replace function public.my_application_status()
returns table (approval_status public.approval_status, changed_at timestamptz, reason text)
language sql
stable
security invoker
set search_path = public
as $$
  select tp.approval_status, e.created_at, e.reason
    from public.technician_profiles tp
    left join lateral (
      select created_at, reason from public.technician_status_events
       where technician_id = tp.id order by created_at desc limit 1
    ) e on true
   where tp.user_id = auth.uid();
$$;

-- Admins review optional licenses ------------------------------------------------------------

create or replace function public.admin_review_credential(p_credential_id uuid, p_verified boolean, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  c public.credentials;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select * into c from public.credentials where id = p_credential_id for update;
  if c.id is null then
    raise exception 'Credential not found' using errcode = 'P0002';
  end if;
  update public.credentials set status = case when p_verified then 'verified' else 'rejected' end::public.credential_status
   where id = c.id;
  insert into public.verification_records (technician_id, user_id, kind, result, credential_id, reviewer_id, notes)
  values (c.technician_id, (select user_id from public.technician_profiles where id = c.technician_id),
          'license', case when p_verified then 'passed' else 'failed' end::public.verification_result,
          c.id, auth.uid(), p_note);
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, before, after)
  values (auth.uid(), 'credential.review', 'credential', c.id,
          jsonb_build_object('status', c.status),
          jsonb_build_object('status', case when p_verified then 'verified' else 'rejected' end, 'note', p_note));
end;
$$;

-- Admins can read a technician's contact email for review (not exposed elsewhere).
create or replace function public.admin_technician_contact(p_technician_id uuid)
returns text
language sql
stable
security definer
set search_path = public
as $$
  select u.email from public.users u join public.technician_profiles tp on tp.user_id = u.id
   where tp.id = p_technician_id and public.is_staff();
$$;

-- Save the whole weekly schedule at once: all blocks replace the old ones, or nothing changes.
-- p_blocks: [{"weekday":1,"start":"15:00","end":"20:00"}, …]
create or replace function public.set_my_weekly_hours(p_blocks jsonb)
returns void
language plpgsql
security invoker
set search_path = public
as $$
declare
  v_tid uuid := public.my_technician_id();
begin
  if v_tid is null then
    raise exception 'Start your Pro profile first' using errcode = 'P0002';
  end if;
  delete from public.availability_rules where technician_id = v_tid;
  insert into public.availability_rules (technician_id, weekday, start_time, end_time)
  select v_tid, (b ->> 'weekday')::smallint, (b ->> 'start')::time, (b ->> 'end')::time
    from jsonb_array_elements(coalesce(p_blocks, '[]'::jsonb)) b;
end;
$$;
