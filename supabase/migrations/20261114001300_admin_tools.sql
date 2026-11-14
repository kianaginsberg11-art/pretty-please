-- Pretty Please · 1300 · admin tools
-- Account suspension, user search, the reports queue, typed settings, catalog
-- auditing and overview counts. Every admin change writes an audit row.

-- ---------------------------------------------------------------------------
-- Account suspension
-- ---------------------------------------------------------------------------

alter table public.users
  add column suspended_at     timestamptz,
  add column suspended_reason text check (char_length(suspended_reason) <= 1000);

-- People can see their own suspension and the reason given.
grant select (suspended_at, suspended_reason) on public.users to authenticated;

-- An account that is neither deleted nor suspended.
create or replace function private.in_good_standing(p_user uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.users where id = p_user and deleted_at is null and suspended_at is null);
$$;
grant execute on function private.in_good_standing(uuid) to anon, authenticated, service_role;

-- Suspension is system-only, like deletion.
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
     or new.deleted_at is distinct from old.deleted_at
     or new.suspended_at is distinct from old.suspended_at
     or new.suspended_reason is distinct from old.suspended_reason then
    raise exception 'These account fields can only be changed by the system' using errcode = '42501';
  end if;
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

-- "Verified and allowed to act": suspended accounts can't report, book or message.
create or replace function public.is_email_verified()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.users
                  where id = auth.uid() and email_verified_at is not null
                    and deleted_at is null and suspended_at is null);
$$;

-- A suspended account's technician profile disappears from public view,
-- without changing its approval status (restoring brings it straight back).
create or replace function public.technician_is_public(p_technician_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.technician_profiles tp
                  where tp.id = p_technician_id and tp.approval_status = 'approved'
                    and private.in_good_standing(tp.user_id));
$$;

drop policy technician_profiles_read on public.technician_profiles;
create policy technician_profiles_read on public.technician_profiles for select
  using (public.technician_is_public(id) or user_id = auth.uid() or public.is_staff());

create or replace function public.is_technician_bookable(p_technician_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (
    select 1
      from public.technician_profiles tp
      join public.users u on u.id = tp.user_id
      left join public.subscriptions s on s.technician_id = tp.id
     where tp.id = p_technician_id
       and tp.approval_status = 'approved'
       and u.email_verified_at is not null
       and u.deleted_at is null
       and u.suspended_at is null
       and (
         coalesce((public.setting('subscription_enforced'))::boolean, false) = false
         or s.status in ('trialing', 'active', 'grace')
       )
  );
$$;

create or replace view public.public_reviews as
select r.id,
       r.technician_id,
       r.rating,
       r.body,
       case when r.display_mode = 'anonymous' then 'Anonymous Verified Customer'
            else nullif(trim(u.first_name || ' ' || left(u.last_name, 1) || case when u.last_name <> '' then '.' else '' end), '')
       end as author_display,
       true as verified_booking,
       r.created_at,
       r.edited_at
  from public.reviews r
  join public.users u on u.id = r.customer_id
  join public.technician_profiles tp on tp.id = r.technician_id
 where r.status = 'published'
   and tp.approval_status = 'approved'
   and private.in_good_standing(tp.user_id);

create or replace view public.technician_stats as
select tp.id as technician_id,
       case when tp.show_completed_count
            then (select count(*) from public.bookings b where b.technician_id = tp.id and b.status = 'completed')
       end as completed_bookings,
       (select count(*) from public.reviews r where r.technician_id = tp.id and r.status = 'published') as review_count,
       (select round(avg(r.rating)::numeric, 2) from public.reviews r where r.technician_id = tp.id and r.status = 'published') as avg_rating,
       exists (select 1 from public.student_verifications sv where sv.user_id = tp.user_id) as student_verified,
       exists (select 1 from public.verification_records vr
                where vr.user_id = tp.user_id and vr.kind = 'identity' and vr.result = 'passed') as identity_verified
  from public.technician_profiles tp
 where tp.approval_status = 'approved'
   and private.in_good_standing(tp.user_id);

create or replace function public.admin_set_account_suspended(p_user_id uuid, p_suspended boolean, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_at     timestamptz;
  v_reason text;
  v_note   text := nullif(trim(coalesce(p_reason, '')), '');
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  if p_user_id = auth.uid() then
    raise exception 'You can''t suspend your own account' using errcode = '42501';
  end if;
  select suspended_at, suspended_reason into v_at, v_reason
    from public.users where id = p_user_id and deleted_at is null for update;
  if not found then
    raise exception 'Account not found' using errcode = 'P0002';
  end if;
  if p_suspended and exists (select 1 from public.user_roles where user_id = p_user_id and role in ('admin', 'moderator')) then
    raise exception 'Remove staff access before suspending this account' using errcode = '42501';
  end if;
  if p_suspended and char_length(coalesce(v_note, '')) < 10 then
    raise exception 'Say why the account is suspended' using errcode = '22023';
  end if;
  if p_suspended = (v_at is not null) then
    return; -- already in that state
  end if;
  update public.users
     set suspended_at     = case when p_suspended then now() end,
         suspended_reason = case when p_suspended then v_note end
   where id = p_user_id;
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, before, after)
  values (auth.uid(), case when p_suspended then 'account.suspend' else 'account.restore' end, 'user', p_user_id,
          jsonb_build_object('suspended', v_at is not null),
          case when p_suspended then jsonb_build_object('suspended', true, 'reason', v_note)
               else jsonb_build_object('suspended', false, 'note', v_note) end);
end;
$$;

-- ---------------------------------------------------------------------------
-- User search and account detail (admins see email addresses here only)
-- ---------------------------------------------------------------------------

create or replace function public.admin_search_users(
  p_query text default '', p_filter text default 'all', p_limit integer default 25, p_offset integer default 0)
returns table (
  id uuid, first_name text, last_name text, email text, roles text[], college text,
  created_at timestamptz, suspended_at timestamptz, deleted_at timestamptz,
  technician_id uuid, technician_name text, technician_status public.approval_status, total bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
declare
  v_q    text := trim(coalesce(p_query, ''));
  v_like text := '%' || replace(replace(replace(trim(coalesce(p_query, '')), '\', '\\'), '%', '\%'), '_', '\_') || '%';
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  if p_filter not in ('all', 'customers', 'technicians', 'staff', 'suspended', 'deleted') then
    raise exception 'Unknown filter %', p_filter using errcode = '22023';
  end if;
  return query
  with r as (
    select ur.user_id, array_agg(ur.role::text order by ur.role) as roles
      from public.user_roles ur group by ur.user_id
  )
  select u.id, u.first_name, u.last_name, u.email, coalesce(r.roles, '{}'), coalesce(c.short_name, c.name),
         u.created_at, u.suspended_at, u.deleted_at,
         tp.id, tp.display_name, tp.approval_status,
         count(*) over ()
    from public.users u
    left join r on r.user_id = u.id
    left join public.colleges c on c.id = u.college_id
    left join public.technician_profiles tp on tp.user_id = u.id
   where (case when p_filter = 'deleted' then u.deleted_at is not null else u.deleted_at is null end)
     and (v_q = ''
          or u.email ilike v_like
          or (u.first_name || ' ' || u.last_name) ilike v_like
          or tp.display_name ilike v_like
          or tp.business_name ilike v_like
          or u.id::text = lower(v_q))
     and case p_filter
           when 'customers'   then 'customer' = any(r.roles)
           when 'technicians' then 'technician' = any(r.roles)
           when 'staff'       then r.roles && array['admin', 'moderator']
           when 'suspended'   then u.suspended_at is not null
           else true
         end
   order by u.created_at desc
   limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end;
$$;

create or replace function public.admin_user_detail(p_user_id uuid)
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  v jsonb;
  v_tp public.technician_profiles;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select * into v_tp from public.technician_profiles where user_id = p_user_id;
  select jsonb_build_object(
           'id', u.id, 'first_name', u.first_name, 'last_name', u.last_name, 'email', u.email,
           'email_verified_at', u.email_verified_at, 'created_at', u.created_at,
           'active_role', u.active_role, 'onboarding_done_at', u.onboarding_done_at,
           'suspended_at', u.suspended_at, 'suspended_reason', u.suspended_reason, 'deleted_at', u.deleted_at,
           'college', coalesce(c.name, null),
           'roles', coalesce((select jsonb_agg(ur.role order by ur.role) from public.user_roles ur where ur.user_id = u.id), '[]'),
           'student_verified', exists (select 1 from public.student_verifications sv where sv.user_id = u.id),
           'technician', case when v_tp.id is null then null else jsonb_build_object(
             'id', v_tp.id, 'display_name', v_tp.display_name, 'slug', v_tp.slug,
             'approval_status', v_tp.approval_status, 'submitted_at', v_tp.submitted_at, 'approved_at', v_tp.approved_at) end,
           'reports_filed', (select count(*) from public.reports rp where rp.reporter_id = u.id),
           'reports_about', coalesce((
             select jsonb_agg(jsonb_build_object('id', rp.id, 'category', rp.category, 'status', rp.status,
                                                 'details', rp.details, 'created_at', rp.created_at) order by rp.created_at desc)
               from public.reports rp
              where (rp.subject_type = 'user' and rp.subject_id = u.id)
                 or (rp.subject_type = 'technician' and rp.subject_id = v_tp.id)), '[]'),
           'history', coalesce((
             select jsonb_agg(jsonb_build_object('id', a.id, 'action', a.action, 'created_at', a.created_at,
                                                 'admin', nullif(trim(au.first_name || ' ' || au.last_name), ''),
                                                 'before', a.before, 'after', a.after) order by a.created_at desc)
               from (select * from public.admin_audit_logs
                      where target_id in (u.id, v_tp.id) order by created_at desc limit 20) a
               left join public.users au on au.id = a.admin_id), '[]'))
    into v
    from public.users u
    left join public.colleges c on c.id = u.college_id
   where u.id = p_user_id;
  return v;
end;
$$;

-- ---------------------------------------------------------------------------
-- Reports
-- ---------------------------------------------------------------------------

-- One open report per person per subject; reporting again adds nothing new.
create unique index reports_one_open_per_reporter on public.reports (reporter_id, subject_type, subject_id)
  where status in ('open', 'investigating');

-- The account behind a reported thing (null when it doesn't exist).
create or replace function private.report_subject_owner(p_type public.report_subject, p_id uuid)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select case p_type
    when 'user'           then (select id from public.users where id = p_id and deleted_at is null)
    when 'technician'     then (select user_id from public.technician_profiles where id = p_id)
    when 'review'         then (select customer_id from public.reviews where id = p_id)
    when 'message'        then (select sender_id from public.messages where id = p_id)
    when 'portfolio_item' then (select tp.user_id from public.portfolio_items pi
                                  join public.technician_profiles tp on tp.id = pi.technician_id where pi.id = p_id)
    when 'booking'        then (select customer_id from public.bookings where id = p_id)
    when 'conversation'   then (select customer_id from public.conversations where id = p_id)
  end;
$$;
grant execute on function private.report_subject_owner(public.report_subject, uuid) to authenticated, service_role;

create or replace function public.guard_report()
returns trigger
language plpgsql
as $$
declare
  v_owner uuid;
begin
  if public.is_privileged() then
    return new;
  end if;
  v_owner := private.report_subject_owner(new.subject_type, new.subject_id);
  if v_owner is null then
    raise exception 'There''s nothing to report there' using errcode = 'P0002';
  end if;
  if new.subject_type in ('user', 'technician') and v_owner = new.reporter_id then
    raise exception 'You can''t report yourself' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger reports_guard before insert on public.reports
  for each row execute function public.guard_report();

-- Staff change reports through admin_update_report so every change is audited.
drop policy reports_staff_update on public.reports;

create or replace function public.admin_update_report(p_report_id uuid, p_status public.report_status, p_note text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before public.reports;
  v_note   text := nullif(trim(coalesce(p_note, '')), '');
  v_closed boolean := p_status in ('resolved', 'dismissed');
begin
  if not public.is_staff() then
    raise exception 'Staff only' using errcode = '42501';
  end if;
  select * into v_before from public.reports where id = p_report_id for update;
  if not found then
    raise exception 'Report not found' using errcode = 'P0002';
  end if;
  if v_closed and char_length(coalesce(v_note, '')) < 5 then
    raise exception 'Say what was done' using errcode = '22023';
  end if;
  update public.reports
     set status      = p_status,
         resolution  = coalesce(v_note, resolution),
         resolved_by = case when v_closed then auth.uid() end,
         resolved_at = case when v_closed then now() end
   where id = p_report_id;
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, before, after)
  values (auth.uid(), 'report.set_status', 'report', p_report_id,
          jsonb_build_object('status', v_before.status, 'resolution', v_before.resolution),
          jsonb_build_object('status', p_status, 'resolution', coalesce(v_note, v_before.resolution)));
end;
$$;

create or replace function public.admin_reports(p_view text default 'open', p_limit integer default 50, p_offset integer default 0)
returns table (
  id uuid, created_at timestamptz, status public.report_status, category public.report_category,
  details text, resolution text, resolved_at timestamptz, resolver_name text,
  subject_type public.report_subject, subject_id uuid, subject_label text, subject_user_id uuid, subject_slug text,
  subject_suspended boolean, reports_on_subject bigint,
  reporter_id uuid, reporter_name text, total bigint)
language plpgsql
stable
security definer
set search_path = public
as $$
#variable_conflict use_column
begin
  if not public.is_staff() then
    raise exception 'Staff only' using errcode = '42501';
  end if;
  return query
  select r.id, r.created_at, r.status, r.category, r.details, r.resolution, r.resolved_at,
         nullif(trim(rv.first_name || ' ' || rv.last_name), ''),
         r.subject_type, r.subject_id,
         case r.subject_type
           when 'technician' then tp.display_name
           when 'user'       then nullif(trim(su.first_name || ' ' || su.last_name), '')
           else initcap(replace(r.subject_type::text, '_', ' '))
         end,
         private.report_subject_owner(r.subject_type, r.subject_id),
         tp.slug,
         coalesce((select o.suspended_at is not null from public.users o
                    where o.id = private.report_subject_owner(r.subject_type, r.subject_id)), false),
         (select count(*) from public.reports x
           where x.subject_type = r.subject_type and x.subject_id = r.subject_id and x.status in ('open', 'investigating')),
         r.reporter_id, nullif(trim(ru.first_name || ' ' || ru.last_name), ''),
         count(*) over ()
    from public.reports r
    left join public.technician_profiles tp on r.subject_type = 'technician' and tp.id = r.subject_id
    left join public.users su on r.subject_type = 'user' and su.id = r.subject_id
    left join public.users ru on ru.id = r.reporter_id
    left join public.users rv on rv.id = r.resolved_by
   where case p_view
           when 'open'   then r.status in ('open', 'investigating')
           when 'closed' then r.status in ('resolved', 'dismissed')
           else true
         end
   -- Open: oldest first, so nothing waits forever. Closed: most recent first.
   order by case when p_view = 'open' then extract(epoch from r.created_at) else -extract(epoch from coalesce(r.resolved_at, r.created_at)) end
   limit least(greatest(p_limit, 1), 100) offset greatest(p_offset, 0);
end;
$$;

-- ---------------------------------------------------------------------------
-- Settings: a setting keeps its JSON type; known settings keep sane ranges.
-- ---------------------------------------------------------------------------

create or replace function public.admin_set_setting(p_key text, p_value jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before jsonb;
  v_num    numeric;
  v_max    numeric;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select value into v_before from public.platform_settings where key = p_key for update;
  if not found then
    raise exception 'Unknown setting %', p_key using errcode = 'P0002';
  end if;
  if jsonb_typeof(v_before) <> jsonb_typeof(p_value) then
    raise exception 'Setting % must stay a %', p_key, jsonb_typeof(v_before) using errcode = '22023';
  end if;
  if jsonb_typeof(p_value) = 'number' then
    v_num := p_value::text::numeric;
    v_max := case p_key
               when 'subscription_price_cents' then 100000
               when 'trial_length_months'      then 12
               when 'request_ttl_hours'        then 168
               when 'payment_ttl_hours'        then 72
               when 'min_notice_minutes'       then 10080
               else 1000000 end;
    if v_num <> trunc(v_num) or v_num < 0 or v_num > v_max then
      raise exception 'Value out of range for %', p_key using errcode = '22023';
    end if;
  end if;
  if p_key = 'trial_reminder_days' and exists (
       select 1 from jsonb_array_elements(p_value) e
        where jsonb_typeof(e) <> 'number' or e::text::numeric not between 1 and 60) then
    raise exception 'Reminder days must be whole numbers from 1 to 60' using errcode = '22023';
  end if;
  if v_before = p_value then
    return;
  end if;
  update public.platform_settings set value = p_value, updated_at = now(), updated_by = auth.uid() where key = p_key;
  insert into public.admin_audit_logs (admin_id, action, target_type, before, after)
  values (auth.uid(), 'setting.update', 'platform_setting',
          jsonb_build_object(p_key, v_before), jsonb_build_object(p_key, p_value));
end;
$$;

create or replace function public.admin_set_default_cancellation_policy(p_policy_id uuid)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before uuid;
  v_before_name text;
  v_after_name text;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select name into v_after_name from public.cancellation_policies where id = p_policy_id;
  if v_after_name is null then
    raise exception 'Policy not found' using errcode = 'P0002';
  end if;
  select id, name into v_before, v_before_name from public.cancellation_policies where is_default;
  if v_before = p_policy_id then
    return;
  end if;
  update public.cancellation_policies set is_default = false where is_default;
  update public.cancellation_policies set is_default = true where id = p_policy_id;
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, before, after)
  values (auth.uid(), 'cancellation_policy.set_default', 'cancellation_policy', p_policy_id,
          jsonb_build_object('default_policy', v_before_name), jsonb_build_object('default_policy', v_after_name));
end;
$$;

-- ---------------------------------------------------------------------------
-- Colleges and categories are edited directly (admin RLS); a trigger audits it.
-- ---------------------------------------------------------------------------

create or replace function private.audit_catalog_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  v_old jsonb := case when tg_op <> 'INSERT' then to_jsonb(old) end;
  v_new jsonb := case when tg_op <> 'DELETE' then to_jsonb(new) end;
begin
  -- Seeds and migrations run without a signed-in person; only people's changes are logged.
  if auth.uid() is null then
    return null;
  end if;
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, before, after)
  values (auth.uid(), tg_table_name || '.' || lower(tg_op), tg_table_name,
          coalesce(v_new ->> 'id', v_old ->> 'id')::uuid, v_old, v_new);
  return null;
end;
$$;

create trigger colleges_audit after insert or update or delete on public.colleges
  for each row execute function private.audit_catalog_change();
create trigger service_categories_audit after insert or update or delete on public.service_categories
  for each row execute function private.audit_catalog_change();

-- ---------------------------------------------------------------------------
-- Overview counts
-- ---------------------------------------------------------------------------

create or replace function public.admin_overview()
returns jsonb
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'Staff only' using errcode = '42501';
  end if;
  return jsonb_build_object(
    'customers',            (select count(*) from public.user_roles ur join public.users u on u.id = ur.user_id
                              where ur.role = 'customer' and u.deleted_at is null),
    'technicians',          (select count(*) from public.technician_profiles tp join public.users u on u.id = tp.user_id
                              where u.deleted_at is null),
    'live_technicians',     (select count(*) from public.technician_profiles tp
                              where tp.approval_status = 'approved' and private.in_good_standing(tp.user_id)),
    'applications_waiting', (select count(*) from public.technician_profiles where approval_status in ('submitted', 'under_review')),
    'open_reports',         (select count(*) from public.reports where status in ('open', 'investigating')),
    'suspended_accounts',   (select count(*) from public.users where suspended_at is not null and deleted_at is null),
    'booking_requests',     (select count(*) from public.bookings),
    'confirmed_bookings',   (select count(*) from public.bookings where status = 'confirmed'),
    'completed_bookings',   (select count(*) from public.bookings where status = 'completed'));
end;
$$;

grant execute on function
  public.admin_set_account_suspended(uuid, boolean, text),
  public.admin_search_users(text, text, integer, integer),
  public.admin_user_detail(uuid),
  public.admin_update_report(uuid, public.report_status, text),
  public.admin_reports(text, integer, integer),
  public.admin_set_setting(text, jsonb),
  public.admin_set_default_cancellation_policy(uuid),
  public.admin_overview()
to authenticated;

-- Category names aren't secret: hidden categories still label existing services.
-- Lists people pick from filter on is_active themselves.
drop policy categories_read on public.service_categories;
create policy categories_read on public.service_categories for select using (true);
