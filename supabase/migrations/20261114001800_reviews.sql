-- Pretty Please · 1800 · reviews and ratings: verified reviews after completed bookings,
-- anonymous display, private client ratings, and moderation.

-- Reviews go through these functions so the 30-day window is enforced.
drop policy if exists reviews_insert on public.reviews;
drop policy if exists reviews_edit on public.reviews;

create or replace function public.submit_review(
  p_booking_id uuid, p_rating integer, p_body text, p_anonymous boolean, p_confirmed boolean)
returns uuid
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
  v_id uuid;
  v_body text := nullif(trim(coalesce(p_body, '')), '');
begin
  select * into b from public.bookings where id = p_booking_id;
  if b.id is null or b.customer_id is distinct from auth.uid() then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;
  if not public.is_email_verified() then
    raise exception 'Your account can''t post reviews right now' using errcode = '42501';
  end if;
  if b.status <> 'completed' then
    raise exception 'Reviews open once the appointment is completed' using errcode = '55000';
  end if;
  if coalesce(b.completed_at, b.ends_at) < now() - interval '30 days' then
    raise exception 'Reviews can be left up to 30 days after the appointment' using errcode = '55000';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Choose a rating from 1 to 5 stars' using errcode = '22023';
  end if;
  if char_length(coalesce(v_body, '')) > 2000 then
    raise exception 'Use 2,000 characters or fewer' using errcode = '22023';
  end if;
  if not coalesce(p_confirmed, false) then
    raise exception 'Confirm this review is about your real appointment' using errcode = '22023';
  end if;
  insert into public.reviews (booking_id, technician_id, customer_id, rating, body, display_mode, confirmed_actual)
  values (b.id, b.technician_id, b.customer_id, p_rating, v_body,
          case when p_anonymous then 'anonymous' else 'name_initial' end::public.review_display, true)
  returning id into v_id;
  return v_id;
exception when unique_violation then
  raise exception 'You''ve already reviewed this booking' using errcode = '23505';
end;
$$;

create or replace function public.update_my_review(p_review_id uuid, p_rating integer, p_body text, p_anonymous boolean)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  r public.reviews;
begin
  select * into r from public.reviews where id = p_review_id and customer_id = auth.uid();
  if r.id is null then
    raise exception 'Review not found' using errcode = 'P0002';
  end if;
  if r.status <> 'published' then
    raise exception 'This review was removed by Pretty Please and can''t be edited' using errcode = '55000';
  end if;
  if r.created_at < now() - interval '30 days' then
    raise exception 'Reviews can be edited for 30 days' using errcode = '55000';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Choose a rating from 1 to 5 stars' using errcode = '22023';
  end if;
  update public.reviews
     set rating = p_rating, body = nullif(trim(coalesce(p_body, '')), ''),
         display_mode = case when p_anonymous then 'anonymous' else 'name_initial' end::public.review_display
   where id = r.id;
end;
$$;

-- Technicians rate clients privately; only staff see these.
create or replace function public.rate_customer(p_booking_id uuid, p_rating integer, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  b public.bookings;
begin
  select * into b from public.bookings where id = p_booking_id;
  if b.id is null or not public.owns_technician(b.technician_id) then
    raise exception 'Booking not found' using errcode = 'P0002';
  end if;
  if b.status not in ('completed', 'no_show') then
    raise exception 'You can rate a client after the appointment' using errcode = '55000';
  end if;
  if p_rating is null or p_rating not between 1 and 5 then
    raise exception 'Choose a rating from 1 to 5' using errcode = '22023';
  end if;
  insert into public.customer_ratings (booking_id, technician_id, customer_id, rating, note)
  values (b.id, b.technician_id, b.customer_id, p_rating, nullif(trim(coalesce(p_note, '')), ''));
exception when unique_violation then
  raise exception 'You''ve already rated this client for this booking' using errcode = '23505';
end;
$$;

create or replace function public.my_customer_rating_exists(p_booking_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.customer_ratings cr join public.bookings b on b.id = cr.booking_id
                  where cr.booking_id = p_booking_id and public.owns_technician(b.technician_id));
$$;

-- Moderation -----------------------------------------------------------------------------------

create or replace function public.admin_reviews(p_status text default 'published', p_limit integer default 25, p_offset integer default 0)
returns table (id uuid, rating smallint, body text, display_mode public.review_display, status public.review_status,
               created_at timestamptz, edited_at timestamptz, booking_id uuid,
               customer_id uuid, customer_name text, technician_id uuid, technician_name text, technician_slug text,
               open_reports bigint, total bigint)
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
  select r.id, r.rating, r.body, r.display_mode, r.status, r.created_at, r.edited_at, r.booking_id,
         r.customer_id, trim(u.first_name || ' ' || u.last_name), r.technician_id, tp.display_name, tp.slug,
         (select count(*) from public.reports rp where rp.subject_type = 'review' and rp.subject_id = r.id and rp.status in ('open', 'investigating')),
         count(*) over ()
    from public.reviews r
    join public.users u on u.id = r.customer_id
    join public.technician_profiles tp on tp.id = r.technician_id
   where p_status = 'all' or r.status::text = p_status
      or (p_status = 'reported' and exists (select 1 from public.reports rp where rp.subject_type = 'review' and rp.subject_id = r.id and rp.status in ('open', 'investigating')))
   order by r.created_at desc
   limit least(greatest(coalesce(p_limit, 25), 1), 100) offset greatest(coalesce(p_offset, 0), 0);
end;
$$;

create or replace function public.admin_set_review_status(p_review_id uuid, p_status public.review_status, p_note text)
returns void
language plpgsql
security definer
set search_path = public
as $$
declare
  v_before public.review_status;
  v_note text := nullif(trim(coalesce(p_note, '')), '');
begin
  if not public.is_staff() then
    raise exception 'Staff only' using errcode = '42501';
  end if;
  select status into v_before from public.reviews where id = p_review_id for update;
  if v_before is null then
    raise exception 'Review not found' using errcode = 'P0002';
  end if;
  if p_status <> 'published' and char_length(coalesce(v_note, '')) < 5 then
    raise exception 'Say why (a few words)' using errcode = '22023';
  end if;
  if v_before = p_status then
    return;
  end if;
  update public.reviews set status = p_status where id = p_review_id;
  insert into public.admin_audit_logs (admin_id, action, target_type, target_id, before, after)
  values (auth.uid(), 'review.set_status', 'review', p_review_id,
          jsonb_build_object('status', v_before), jsonb_build_object('status', p_status, 'note', v_note));
end;
$$;

grant execute on function public.submit_review(uuid, integer, text, boolean, boolean) to authenticated;
grant execute on function public.update_my_review(uuid, integer, text, boolean) to authenticated;
grant execute on function public.rate_customer(uuid, integer, text) to authenticated;
grant execute on function public.my_customer_rating_exists(uuid) to authenticated;
grant execute on function public.admin_reviews(text, integer, integer) to authenticated;
grant execute on function public.admin_set_review_status(uuid, public.review_status, text) to authenticated;
