-- Pretty Please · 0800 · public read models
-- These views intentionally run with the owner's rights (they bypass RLS) so they
-- can publish aggregates and masked names without exposing the private rows
-- behind them. Each one selects only safe columns.

-- Reviews as the public sees them. Anonymous reviews never expose the author.
create view public.public_reviews as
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
   and tp.approval_status = 'approved';

-- Counts come only from real records; nobody can type them in.
create view public.technician_stats as
select tp.id as technician_id,
       case when tp.show_completed_count
            then (select count(*) from public.bookings b where b.technician_id = tp.id and b.status = 'completed')
       end as completed_bookings,
       (select count(*) from public.reviews r where r.technician_id = tp.id and r.status = 'published') as review_count,
       (select round(avg(r.rating)::numeric, 2) from public.reviews r where r.technician_id = tp.id and r.status = 'published') as avg_rating
  from public.technician_profiles tp
 where tp.approval_status = 'approved';

grant select on public.public_reviews, public.technician_stats to anon, authenticated;

comment on view public.public_reviews is 'Owner-rights view: masks reviewer identity for anonymous reviews.';
comment on view public.technician_stats is 'Owner-rights view: aggregates only, computed from bookings and reviews.';
