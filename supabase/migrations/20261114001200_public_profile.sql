-- Pretty Please · 1200 · public badges on technician profiles
-- Adds yes/no badge flags to the public stats view. Only the flags are exposed,
-- never the email or verification details behind them.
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
 where tp.approval_status = 'approved';
