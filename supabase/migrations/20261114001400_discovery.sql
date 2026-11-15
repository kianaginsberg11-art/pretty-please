-- Pretty Please · 1400 · discovery: search, explore rows, favorites
-- Results come only from approved technicians in good standing. Ratings are null
-- (never 0) when a technician has no published reviews.

-- Card data for one technician, shared by search and the Saved list.
create or replace view private.technician_cards as
select tp.id,
       tp.slug,
       tp.display_name,
       tp.headline,
       tp.photo_path,
       tp.college_id,
       tp.approved_at,
       c.short_name as college_short_name,
       (select pimg.storage_path
          from public.portfolio_items pi
          join public.portfolio_images pimg on pimg.portfolio_item_id = pi.id
         where pi.technician_id = tp.id and pi.moderation_status = 'approved'
         order by pi.created_at desc, pimg.sort_order
         limit 1) as cover_path,
       (select min(s.price_cents) from public.services s
         where s.technician_id = tp.id and s.is_active and s.archived_at is null) as from_price_cents,
       (select l.public_label from public.service_locations l
         where l.technician_id = tp.id and l.is_active order by l.created_at limit 1) as area_label,
       (select count(*) from public.reviews r where r.technician_id = tp.id and r.status = 'published')::int as review_count,
       (select round(avg(r.rating)::numeric, 1) from public.reviews r where r.technician_id = tp.id and r.status = 'published') as avg_rating,
       exists (select 1 from public.student_verifications sv where sv.user_id = tp.user_id) as student_verified,
       exists (select 1 from public.credentials cr where cr.technician_id = tp.id and cr.status = 'verified' and cr.is_public) as license_verified
  from public.technician_profiles tp
  left join public.colleges c on c.id = tp.college_id
 where tp.approval_status = 'approved'
   and private.in_good_standing(tp.user_id);

-- Miles between two points (haversine). Null when either point is unknown.
create or replace function private.miles_between(lat1 double precision, lng1 double precision,
                                                 lat2 double precision, lng2 double precision)
returns double precision
language sql
immutable
as $$
  select case when lat1 is null or lng1 is null or lat2 is null or lng2 is null then null
    else 3958.8 * 2 * asin(sqrt(
      power(sin(radians(lat2 - lat1) / 2), 2)
      + cos(radians(lat1)) * cos(radians(lat2)) * power(sin(radians(lng2 - lng1) / 2), 2)))
  end;
$$;

-- Nearest public service area of a technician to a point.
create or replace function private.technician_distance(p_technician_id uuid, p_lat double precision, p_lng double precision)
returns double precision
language sql
stable
security definer
set search_path = public
as $$
  select min(private.miles_between(p_lat, p_lng, coalesce(l.public_lat, c.lat), coalesce(l.public_lng, c.lng)))
    from public.service_locations l
    left join public.colleges c on c.id = l.college_id
   where l.technician_id = p_technician_id and l.is_active;
$$;

grant usage on schema private to anon, authenticated;
grant execute on function private.miles_between(double precision, double precision, double precision, double precision) to anon, authenticated;
grant execute on function private.technician_distance(uuid, double precision, double precision) to anon, authenticated;

-- The search. Every filter is optional.
--   p_sort: recommended · rating · price_low · price_high · newest · distance
--   p_near_college: measure distance from this campus (defaults to none)
create or replace function public.search_technicians(
  p_query          text default '',
  p_category       text default null,      -- category slug
  p_college_id     uuid default null,      -- only technicians at this college
  p_near_college   uuid default null,
  p_radius_miles   numeric default null,
  p_max_price_cents integer default null,
  p_min_rating     numeric default null,
  p_location_kind  text default null,      -- establishment · home_studio · mobile · other
  p_verified_only  boolean default false,  -- student or license verified
  p_available_days integer default null,   -- has an open time in the next N days (milestone 7)
  p_sort           text default 'recommended',
  p_limit          integer default 24,
  p_offset         integer default 0)
returns table (
  id uuid, slug text, display_name text, headline text, photo_path text, cover_path text,
  college_short_name text, area_label text, from_price_cents integer, review_count integer,
  avg_rating numeric, student_verified boolean, license_verified boolean,
  distance_miles numeric, matched_service text, total bigint)
language plpgsql
stable
security definer
set search_path = public, extensions
as $$
#variable_conflict use_column
declare
  v_q    text := nullif(trim(coalesce(p_query, '')), '');
  v_like text;
  v_lat  double precision;
  v_lng  double precision;
begin
  if p_sort not in ('recommended', 'rating', 'price_low', 'price_high', 'newest', 'distance') then
    raise exception 'Unknown sort %', p_sort using errcode = '22023';
  end if;
  if v_q is not null then
    v_like := '%' || replace(replace(replace(left(v_q, 80), '\', '\\'), '%', '\%'), '_', '\_') || '%';
  end if;
  if p_near_college is not null then
    select lat, lng into v_lat, v_lng from public.colleges where id = p_near_college;
  end if;

  return query
  with base as (
    select tc.*,
           round(private.technician_distance(tc.id, v_lat, v_lng)::numeric, 1) as dist,
           (select s.title from public.services s
              join public.service_categories sc on sc.id = s.category_id
             where s.technician_id = tc.id and s.is_active and s.archived_at is null
               and (p_category is null or sc.slug = p_category)
               and (v_like is null or s.title ilike v_like or sc.name ilike v_like)
             order by s.price_cents limit 1) as svc
      from private.technician_cards tc
  ), filtered as (
    select b.* from base b
     where (p_college_id is null or b.college_id = p_college_id)
       and (p_category is null or exists (
             select 1 from public.services s join public.service_categories sc on sc.id = s.category_id
              where s.technician_id = b.id and s.is_active and s.archived_at is null and sc.slug = p_category))
       and (v_like is null
            or b.display_name ilike v_like or coalesce(b.headline, '') ilike v_like
            or b.svc is not null)
       and (p_max_price_cents is null or b.from_price_cents <= p_max_price_cents)
       and (p_min_rating is null or b.avg_rating >= p_min_rating)
       and (p_location_kind is null or exists (
             select 1 from public.service_locations l
              where l.technician_id = b.id and l.is_active and l.kind::text = p_location_kind))
       and (not p_verified_only or b.student_verified or b.license_verified)
       and (p_radius_miles is null or v_lat is null or b.dist <= p_radius_miles)
       and (p_available_days is null or private.has_open_time(b.id, p_available_days))
  )
  select f.id, f.slug, f.display_name, f.headline, f.photo_path, f.cover_path,
         f.college_short_name, f.area_label, f.from_price_cents, f.review_count,
         f.avg_rating, f.student_verified, f.license_verified, f.dist,
         case when v_like is not null or p_category is not null then f.svc end,
         count(*) over ()
    from filtered f
   order by
     case when p_sort = 'rating' then coalesce(f.avg_rating, 0) end desc nulls last,
     case when p_sort = 'rating' then f.review_count end desc,
     case when p_sort = 'price_low' then f.from_price_cents end asc nulls last,
     case when p_sort = 'price_high' then f.from_price_cents end desc nulls last,
     case when p_sort = 'distance' then f.dist end asc nulls last,
     case when p_sort = 'newest' then f.approved_at end desc nulls last,
     -- Recommended: name matches first, then reviewed and rated, then newest.
     case when p_sort = 'recommended' and v_q is not null then
       greatest(similarity(f.display_name, v_q), similarity(coalesce(f.headline, ''), v_q)) end desc nulls last,
     case when p_sort = 'recommended' then coalesce(f.avg_rating, 0) * ln(2 + f.review_count) end desc nulls last,
     f.approved_at desc nulls last,
     f.id
   limit greatest(1, least(coalesce(p_limit, 24), 60))
  offset greatest(0, coalesce(p_offset, 0));
end;
$$;
grant execute on function public.search_technicians(text, text, uuid, uuid, numeric, integer, numeric, text, boolean, integer, text, integer, integer)
  to anon, authenticated;

-- Which categories have at least one live listing, for the Explore chips.
create or replace function public.category_listing_counts()
returns table (slug text, name text, icon text, sort_order integer, listings bigint)
language sql
stable
security definer
set search_path = public
as $$
  select sc.slug, sc.name, sc.icon, sc.sort_order,
         (select count(distinct s.technician_id) from public.services s
            join private.technician_cards tc on tc.id = s.technician_id
           where s.category_id = sc.id and s.is_active and s.archived_at is null)
    from public.service_categories sc
   where sc.is_active
   order by sc.sort_order, sc.name;
$$;
grant execute on function public.category_listing_counts() to anon, authenticated;

-- Favorites -----------------------------------------------------------------------------

create or replace function public.guard_favorite()
returns trigger
language plpgsql
as $$
begin
  if public.is_privileged() then
    return new;
  end if;
  if not public.technician_is_public(new.technician_id) then
    raise exception 'That profile isn''t available' using errcode = 'P0002';
  end if;
  if public.owns_technician(new.technician_id) then
    raise exception 'You can''t save your own profile' using errcode = '22023';
  end if;
  return new;
end;
$$;
create trigger favorites_guard before insert on public.favorites
  for each row execute function public.guard_favorite();

-- Saved technicians as cards. Hidden or suspended profiles drop out but stay saved,
-- so they come back if the profile does.
create or replace function public.my_saved_technicians()
returns table (
  id uuid, slug text, display_name text, headline text, photo_path text, cover_path text,
  college_short_name text, area_label text, from_price_cents integer, review_count integer,
  avg_rating numeric, student_verified boolean, license_verified boolean, saved_at timestamptz)
language sql
stable
security definer
set search_path = public
as $$
  select tc.id, tc.slug, tc.display_name, tc.headline, tc.photo_path, tc.cover_path,
         tc.college_short_name, tc.area_label, tc.from_price_cents, tc.review_count,
         tc.avg_rating, tc.student_verified, tc.license_verified, f.created_at
    from public.favorites f
    join private.technician_cards tc on tc.id = f.technician_id
   where f.user_id = auth.uid()
   order by f.created_at desc;
$$;
grant execute on function public.my_saved_technicians() to authenticated;

create index if not exists favorites_technician_idx on public.favorites (technician_id);
create index if not exists services_technician_active_idx on public.services (technician_id) where is_active and archived_at is null;
