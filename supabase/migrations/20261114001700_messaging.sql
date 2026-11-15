-- Pretty Please · 1700 · messaging: starting conversations, inbox lists, unread counts,
-- blocking, and staff tools for reported conversations.

-- Clients start a conversation with a public technician; technicians can only start
-- one with someone who has booked them. One conversation per client–technician pair.
create or replace function public.start_conversation(
  p_technician_id uuid default null,
  p_customer_id   uuid default null,
  p_booking_id    uuid default null)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  v_customer uuid;
  v_tech uuid;
  v_id uuid;
begin
  if not public.is_email_verified() then
    raise exception 'Confirm your email address before sending messages' using errcode = '42501';
  end if;
  if p_technician_id is not null then
    v_customer := auth.uid();
    v_tech := p_technician_id;
    if public.owns_technician(v_tech) then
      raise exception 'You can''t message yourself' using errcode = '22023';
    end if;
    if not public.technician_is_public(v_tech)
       and not exists (select 1 from public.bookings where customer_id = v_customer and technician_id = v_tech) then
      raise exception 'That profile isn''t available' using errcode = 'P0002';
    end if;
  elsif p_customer_id is not null then
    v_tech := public.my_technician_id();
    v_customer := p_customer_id;
    if v_tech is null or not exists (select 1 from public.bookings where customer_id = v_customer and technician_id = v_tech) then
      raise exception 'You can message clients once they''ve booked you' using errcode = '42501';
    end if;
  else
    raise exception 'Say who to message' using errcode = '22023';
  end if;

  insert into public.conversations (customer_id, technician_id)
  values (v_customer, v_tech)
  on conflict (customer_id, technician_id) do nothing
  returning id into v_id;
  if v_id is null then
    select id into v_id from public.conversations where customer_id = v_customer and technician_id = v_tech;
  end if;
  if p_booking_id is not null then
    update public.conversations set booking_id = p_booking_id
     where id = v_id
       and exists (select 1 from public.bookings b where b.id = p_booking_id and b.customer_id = v_customer and b.technician_id = v_tech);
  end if;
  return v_id;
end;
$$;
grant execute on function public.start_conversation(uuid, uuid, uuid) to authenticated;

-- The other person in a conversation, from the caller's point of view.
create or replace function private.conversation_other(c public.conversations)
returns uuid
language sql
stable
security definer
set search_path = public
as $$
  select case when c.customer_id = auth.uid()
              then (select user_id from public.technician_profiles where id = c.technician_id)
              else c.customer_id end;
$$;

-- Inbox for one side: 'customer' (conversations where I'm the client) or 'technician'.
create or replace function public.my_conversations(p_side text)
returns table (
  id uuid, other_user_id uuid, other_name text, other_photo text, other_avatar text, other_slug text,
  booking_id uuid, last_body text, last_from_me boolean, last_message_at timestamptz,
  unread integer, blocked_by_me boolean, blocked_me boolean)
language sql
stable
security definer
set search_path = public
as $$
  with mine as (
    select c.* from public.conversations c
     where (p_side = 'customer' and c.customer_id = auth.uid())
        or (p_side = 'technician' and c.technician_id = public.my_technician_id())
  )
  select c.id,
         o.id,
         case when p_side = 'customer' then tp.display_name
              else nullif(trim(o.first_name || ' ' || left(o.last_name, 1) || case when o.last_name <> '' then '.' else '' end), '') end,
         case when p_side = 'customer' then tp.photo_path end,
         case when p_side = 'technician' then o.avatar_path end,
         case when p_side = 'customer' then tp.slug end,
         c.booking_id,
         lm.body,
         lm.sender_id = auth.uid(),
         c.last_message_at,
         (select count(*) from public.messages m
           where m.conversation_id = c.id and m.sender_id <> auth.uid() and m.hidden_at is null
             and m.created_at > coalesce((select r.last_read_at from public.conversation_reads r
                                           where r.conversation_id = c.id and r.user_id = auth.uid()), '-infinity'))::int,
         exists (select 1 from public.user_blocks where blocker_id = auth.uid() and blocked_id = o.id),
         exists (select 1 from public.user_blocks where blocker_id = o.id and blocked_id = auth.uid())
    from mine c
    join public.technician_profiles tp on tp.id = c.technician_id
    join public.users o on o.id = case when p_side = 'customer' then tp.user_id else c.customer_id end
    left join lateral (select m.body, m.sender_id from public.messages m
                        where m.conversation_id = c.id and m.hidden_at is null
                        order by m.created_at desc limit 1) lm on true
   where c.last_message_at is not null or c.booking_id is not null
   order by coalesce(c.last_message_at, c.created_at) desc;
$$;
grant execute on function public.my_conversations(text) to authenticated;

create or replace function public.my_unread_messages(p_side text)
returns integer
language sql
stable
security definer
set search_path = public
as $$
  select coalesce(sum(unread), 0)::int from public.my_conversations(p_side);
$$;
grant execute on function public.my_unread_messages(text) to authenticated;

create or replace function public.mark_conversation_read(p_conversation_id uuid)
returns void
language sql
security invoker
set search_path = public
as $$
  insert into public.conversation_reads (conversation_id, user_id, last_read_at)
  values (p_conversation_id, auth.uid(), now())
  on conflict (conversation_id, user_id) do update set last_read_at = excluded.last_read_at;
$$;
grant execute on function public.mark_conversation_read(uuid) to authenticated;

-- Hidden messages stay in the table for moderation but never reach participants.
drop policy messages_participants_read on public.messages;
create policy messages_participants_read on public.messages for select to authenticated
  using ((hidden_at is null and exists (select 1 from public.conversations c where c.id = conversation_id))
         or sender_id = auth.uid());

-- Staff tools ------------------------------------------------------------------------------------

create or replace function public.admin_conversation(p_conversation_id uuid)
returns table (id uuid, sender_id uuid, sender_name text, body text, hidden_at timestamptz, created_at timestamptz)
language plpgsql
stable
security definer
set search_path = public
as $$
begin
  if not public.is_staff() then
    raise exception 'Staff only' using errcode = '42501';
  end if;
  return query
  select m.id, m.sender_id, trim(u.first_name || ' ' || u.last_name), m.body, m.hidden_at, m.created_at
    from public.messages m join public.users u on u.id = m.sender_id
   where m.conversation_id = p_conversation_id
   order by m.created_at;
end;
$$;
grant execute on function public.admin_conversation(uuid) to authenticated;

create or replace function public.admin_set_message_hidden(p_message_id uuid, p_hidden boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_conv uuid;
begin
  if not public.is_staff() then
    raise exception 'Staff only' using errcode = '42501';
  end if;
  update public.messages set hidden_at = case when p_hidden then now() end where id = p_message_id returning conversation_id into v_conv;
  if v_conv is null then
    raise exception 'Message not found' using errcode = 'P0002';
  end if;
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, before, after)
  values (auth.uid(), case when p_hidden then 'message.hide' else 'message.unhide' end, 'message', p_message_id,
          jsonb_build_object('conversation', v_conv), null);
end;
$$;
grant execute on function public.admin_set_message_hidden(uuid, boolean) to authenticated;

-- Live updates for participants (Supabase Realtime respects the read policies above).
do $$
begin
  if exists (select 1 from pg_publication where pubname = 'supabase_realtime') then
    execute 'alter publication supabase_realtime add table public.messages';
  end if;
end $$;
