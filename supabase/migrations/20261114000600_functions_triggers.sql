-- Pretty Please · 0600 · auth helpers and the triggers that enforce business rules
-- Rules live here, not in the UI: hiding a button is never a permission.

-- Who is calling? -------------------------------------------------------------------

-- Server-side code (service role, migrations, security-definer functions) is privileged.
create or replace function public.is_privileged()
returns boolean
language sql
stable
as $$
  select current_user in ('postgres', 'service_role', 'supabase_admin');
$$;

create or replace function public.has_role(p_role public.app_role)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.user_roles where user_id = auth.uid() and role = p_role);
$$;

create or replace function public.is_admin()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role('admin');
$$;

create or replace function public.is_staff()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select public.has_role('admin') or public.has_role('moderator');
$$;

create or replace function public.my_technician_id()
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select id from public.technician_profiles where user_id = auth.uid();
$$;

create or replace function public.is_email_verified()
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.users where id = auth.uid() and email_verified_at is not null and deleted_at is null);
$$;

create or replace function public.setting(p_key text)
returns jsonb
language sql
stable
security definer
set search_path = public
as $$
  select value from public.platform_settings where key = p_key;
$$;

-- Account sync with Supabase Auth -----------------------------------------------------

create or replace function public.handle_new_auth_user()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
declare
  meta jsonb := coalesce(new.raw_user_meta_data, '{}'::jsonb);
begin
  insert into public.users (id, email, first_name, last_name, email_verified_at)
  values (
    new.id,
    new.email,
    left(coalesce(meta ->> 'first_name', meta ->> 'given_name', split_part(meta ->> 'full_name', ' ', 1), ''), 60),
    left(coalesce(meta ->> 'last_name', meta ->> 'family_name', nullif(substr(meta ->> 'full_name', strpos(meta ->> 'full_name', ' ') + 1), meta ->> 'full_name'), ''), 60),
    new.email_confirmed_at
  );
  return new;
end;
$$;

create trigger on_auth_user_created after insert on auth.users
  for each row execute function public.handle_new_auth_user();

create or replace function public.handle_auth_user_updated()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.users
     set email = new.email,
         email_verified_at = new.email_confirmed_at
   where id = new.id;
  return new;
end;
$$;

create trigger on_auth_user_updated after update of email, email_confirmed_at on auth.users
  for each row execute function public.handle_auth_user_updated();

-- Column protection -----------------------------------------------------------------

create or replace function public.protect_user_columns()
returns trigger
language plpgsql
as $$
begin
  if public.is_privileged() then
    return new;
  end if;
  if new.id is distinct from old.id
     or new.email is distinct from old.email
     or new.email_verified_at is distinct from old.email_verified_at
     or new.deleted_at is distinct from old.deleted_at then
    raise exception 'These account fields can only be changed by the system' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger users_protect before update on public.users
  for each row execute function public.protect_user_columns();

-- Owners may only submit (draft/rejected → submitted). Everything else is admin-only
-- and goes through admin functions, which also write the audit log.
create or replace function public.guard_technician_profile()
returns trigger
language plpgsql
as $$
begin
  if tg_op = 'INSERT' then
    if not public.is_privileged() and new.approval_status <> 'draft' then
      raise exception 'New technician profiles start as drafts' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.user_id is distinct from old.user_id then
    raise exception 'A profile cannot change owner' using errcode = '42501';
  end if;

  if new.approval_status is distinct from old.approval_status then
    if not public.is_privileged()
       and not (old.approval_status in ('draft', 'rejected') and new.approval_status = 'submitted') then
      raise exception 'Approval status % → % is not allowed here', old.approval_status, new.approval_status
        using errcode = '42501';
    end if;
    if new.approval_status = 'submitted' then
      new.submitted_at := now();
    elsif new.approval_status = 'approved' and new.approved_at is null then
      new.approved_at := now();
    end if;
  elsif not public.is_privileged() and new.approved_at is distinct from old.approved_at then
    raise exception 'approved_at is set by the system' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger technician_profiles_guard before insert or update on public.technician_profiles
  for each row execute function public.guard_technician_profile();

-- Status history + one-time trial on first approval.
create or replace function public.after_technician_status_change()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.approval_status is distinct from old.approval_status then
    insert into public.technician_status_events (technician_id, from_status, to_status, actor_id)
    values (new.id, case when tg_op = 'UPDATE' then old.approval_status end, new.approval_status, auth.uid());
  end if;

  -- Acceptance test H: the trial starts at approval, once per person, ever.
  if new.approval_status = 'approved' and (tg_op = 'INSERT' or old.approval_status <> 'approved') then
    insert into public.trial_grants (user_id) values (new.user_id) on conflict do nothing;
    if found then
      insert into public.subscriptions (technician_id, user_id, status, trial_started_at, trial_ends_at)
      values (new.id, new.user_id, 'trialing', now(), now() + interval '1 month')
      on conflict (technician_id) do nothing;
    end if;
  end if;
  return new;
end;
$$;
create trigger technician_profiles_status_after after insert or update of approval_status on public.technician_profiles
  for each row execute function public.after_technician_status_change();

-- Licenses are optional and self-reported. Only the system can mark one verified;
-- editing license details drops it back to self-reported.
create or replace function public.guard_credential()
returns trigger
language plpgsql
as $$
begin
  if public.is_privileged() then
    return new;
  end if;
  if tg_op = 'INSERT' then
    new.status := 'self_reported';
  elsif new.status is distinct from old.status then
    raise exception 'Credential status is set by Pretty Please staff' using errcode = '42501';
  elsif (new.license_number, new.license_type, new.issuing_authority, new.expires_on, new.kind)
        is distinct from (old.license_number, old.license_type, old.issuing_authority, old.expires_on, old.kind) then
    new.status := 'self_reported';
  end if;
  return new;
end;
$$;
create trigger credentials_guard before insert or update on public.credentials
  for each row execute function public.guard_credential();

-- Bookings: every status change must follow the state machine --------------------------
-- Booking functions declare who is acting with: set_config('pp.actor', 'technician', true)

create or replace function public.guard_booking()
returns trigger
language plpgsql
as $$
declare
  v_actor text := nullif(current_setting('pp.actor', true), '');
begin
  if tg_op = 'INSERT' then
    if new.status <> 'pending' and not public.is_privileged() then
      raise exception 'Bookings start as pending' using errcode = '42501';
    end if;
    return new;
  end if;

  if new.status is distinct from old.status then
    if v_actor is null then
      raise exception 'Booking status changes must name an actor (pp.actor)' using errcode = '42501';
    end if;
    if not public.booking_transition_allowed(old.status, new.status, v_actor::public.booking_actor) then
      raise exception 'Booking cannot move from % to % (actor: %)', old.status, new.status, v_actor
        using errcode = '23514';
    end if;
    if new.status = 'cancelled' and new.cancelled_at is null then
      new.cancelled_at := now();
    elsif new.status = 'completed' and new.completed_at is null then
      new.completed_at := now();
    end if;
  end if;

  if (new.customer_id, new.technician_id, new.service_snapshot, new.total_cents)
     is distinct from (old.customer_id, old.technician_id, old.service_snapshot, old.total_cents) then
    raise exception 'Agreed booking terms cannot be edited' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger bookings_guard before insert or update on public.bookings
  for each row execute function public.guard_booking();

create or replace function public.log_booking_event()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  if tg_op = 'INSERT' or new.status is distinct from old.status then
    insert into public.booking_events (booking_id, from_status, to_status, actor, actor_id, reason)
    values (
      new.id,
      case when tg_op = 'UPDATE' then old.status end,
      new.status,
      coalesce(nullif(current_setting('pp.actor', true), ''), 'customer')::public.booking_actor,
      auth.uid(),
      nullif(current_setting('pp.reason', true), '')
    );
  end if;
  return new;
end;
$$;
create trigger bookings_log_event after insert or update of status on public.bookings
  for each row execute function public.log_booking_event();

-- Guard triggers run as the caller, so public.is_privileged() reflects who is really
-- acting. Lookups that need to see past row security live in the `private` schema,
-- which the Supabase API does not expose.
create schema if not exists private;
grant usage on schema private to anon, authenticated, service_role;

create or replace function private.message_block_reason(p_conversation_id uuid, p_sender_id uuid)
returns text
language plpgsql
stable
security definer
set search_path = public
as $$
declare
  c public.conversations;
  v_other uuid;
  v_recent integer;
begin
  -- (is_privileged() is always true inside a definer function, so check the JWT user instead.)
  if auth.uid() is not null and p_sender_id is distinct from auth.uid() then
    return 'Not allowed';
  end if;
  select * into c from public.conversations where id = p_conversation_id;
  if c.id is null then
    return 'Conversation not found';
  end if;
  v_other := case when c.customer_id = p_sender_id
                  then (select user_id from public.technician_profiles where id = c.technician_id)
                  else c.customer_id end;
  if exists (select 1 from public.user_blocks
              where (blocker_id = v_other and blocked_id = p_sender_id)
                 or (blocker_id = p_sender_id and blocked_id = v_other)) then
    return 'Messaging is not available in this conversation';
  end if;
  select count(*) into v_recent from public.messages
   where sender_id = p_sender_id and created_at > now() - interval '1 minute';
  if v_recent >= 20 then
    return 'You are sending messages too quickly. Try again in a minute.';
  end if;
  return null;
end;
$$;

-- Reviews and ratings only follow a completed booking (acceptance test F) ---------------

create or replace function public.guard_review()
returns trigger
language plpgsql
as $$
declare
  b public.bookings;
begin
  if tg_op = 'INSERT' then
    select * into b from public.bookings where id = new.booking_id;  -- under the caller's row security
    if b.id is null or b.status <> 'completed' then
      raise exception 'Reviews are only possible after a completed booking' using errcode = '42501';
    end if;
    if b.customer_id <> new.customer_id or b.technician_id <> new.technician_id then
      raise exception 'Review does not match the booking' using errcode = '42501';
    end if;
    if not public.is_privileged() and new.customer_id is distinct from auth.uid() then
      raise exception 'You can only review your own booking' using errcode = '42501';
    end if;
    if not public.is_privileged() then
      new.status := 'published';
    end if;
    return new;
  end if;

  if (new.booking_id, new.technician_id, new.customer_id) is distinct from (old.booking_id, old.technician_id, old.customer_id) then
    raise exception 'Review ownership cannot change' using errcode = '42501';
  end if;
  if new.status is distinct from old.status and not (public.is_privileged() or public.is_staff()) then
    raise exception 'Only moderators can change review status' using errcode = '42501';
  end if;
  if (new.rating, new.body, new.display_mode) is distinct from (old.rating, old.body, old.display_mode) then
    new.edited_at := now();
  end if;
  return new;
end;
$$;
create trigger reviews_guard before insert or update on public.reviews
  for each row execute function public.guard_review();

create or replace function public.guard_customer_rating()
returns trigger
language plpgsql
as $$
declare
  b public.bookings;
begin
  select * into b from public.bookings where id = new.booking_id;  -- under the caller's row security
  if b.id is null or b.status not in ('completed', 'no_show') then
    raise exception 'Ratings are only possible after the appointment' using errcode = '42501';
  end if;
  if b.customer_id <> new.customer_id or b.technician_id <> new.technician_id then
    raise exception 'Rating does not match the booking' using errcode = '42501';
  end if;
  if not public.is_privileged() and new.technician_id is distinct from public.my_technician_id() then
    raise exception 'You can only rate your own clients' using errcode = '42501';
  end if;
  return new;
end;
$$;
create trigger customer_ratings_guard before insert or update on public.customer_ratings
  for each row execute function public.guard_customer_rating();

-- Messaging: verified, not blocked, rate-limited ------------------------------------------

create or replace function public.guard_message()
returns trigger
language plpgsql
as $$
declare
  v_reason text;
begin
  if public.is_privileged() then
    return new;
  end if;
  if not public.is_email_verified() then
    raise exception 'Verify your email before sending messages' using errcode = '42501';
  end if;
  v_reason := private.message_block_reason(new.conversation_id, new.sender_id);
  if v_reason is not null then
    raise exception '%', v_reason using errcode = '42501';
  end if;
  new.hidden_at := null;
  return new;
end;
$$;
create trigger messages_guard before insert on public.messages
  for each row execute function public.guard_message();

create or replace function public.touch_conversation()
returns trigger
language plpgsql
security definer
set search_path = public
as $$
begin
  update public.conversations set last_message_at = new.created_at where id = new.conversation_id;
  return new;
end;
$$;
create trigger messages_touch_conversation after insert on public.messages
  for each row execute function public.touch_conversation();

-- Bookability (mirrors packages/core/src/roles.ts isBookable) ------------------------------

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
       and (
         coalesce((public.setting('subscription_enforced'))::boolean, false) = false
         or s.status in ('trialing', 'active', 'grace')
       )
  );
$$;

-- Admin actions always leave an audit row ----------------------------------------------------

create or replace function public.admin_set_technician_status(
  p_technician_id uuid, p_status public.approval_status, p_reason text default null)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before public.approval_status;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select approval_status into v_before from public.technician_profiles where id = p_technician_id for update;
  if v_before is null then
    raise exception 'Technician not found' using errcode = 'P0002';
  end if;
  update public.technician_profiles set approval_status = p_status where id = p_technician_id;
  update public.technician_status_events
     set reason = p_reason
   where id = (select id from public.technician_status_events
                where technician_id = p_technician_id order by created_at desc limit 1);
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, before, after)
  values (auth.uid(), 'technician.set_status', 'technician_profile', p_technician_id,
          jsonb_build_object('approval_status', v_before),
          jsonb_build_object('approval_status', p_status, 'reason', p_reason));
end;
$$;

create or replace function public.admin_set_setting(p_key text, p_value jsonb)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before jsonb;
begin
  if not public.is_admin() then
    raise exception 'Admins only' using errcode = '42501';
  end if;
  select value into v_before from public.platform_settings where key = p_key;
  update public.platform_settings set value = p_value, updated_at = now(), updated_by = auth.uid() where key = p_key;
  if not found then
    raise exception 'Unknown setting %', p_key using errcode = 'P0002';
  end if;
  insert into public.admin_audit_logs (admin_id, action, target_type, before, after)
  values (auth.uid(), 'setting.update', 'platform_setting',
          jsonb_build_object(p_key, v_before), jsonb_build_object(p_key, p_value));
end;
$$;
