-- Pretty Please · 0100 (Dec 2026) · explicit table grants
-- Some new Supabase projects (for example ones created through Vercel) don't give the API
-- roles access to new tables by default. Grant it explicitly; row-level security still
-- decides which rows each person sees. Then re-apply the column limits from earlier
-- migrations, because a table-wide grant would otherwise widen them.

grant usage on schema public to anon, authenticated, service_role;
grant select, insert, update, delete on all tables in schema public to anon, authenticated;
grant all on all tables in schema public to service_role;
grant usage, select on all sequences in schema public to anon, authenticated, service_role;
alter default privileges in schema public grant all on tables to anon, authenticated, service_role;
alter default privileges in schema public grant all on sequences to anon, authenticated, service_role;

revoke select on public.users from anon, authenticated;
grant select (id, first_name, last_name, email_verified_at, adult_confirmed_at, terms_accepted_at,
              college_id, active_role, avatar_path, onboarding_done_at, deleted_at, created_at, updated_at,
              suspended_at, suspended_reason)
  on public.users to authenticated;

revoke select on public.verification_records from anon, authenticated;
grant select (id, technician_id, user_id, kind, result, credential_id, decided_at)
  on public.verification_records to authenticated;

revoke select on public.credentials from anon;
grant select (id, technician_id, kind, title, license_type, issuing_authority, expires_on, scope, status, is_public, created_at)
  on public.credentials to anon;

revoke select on public.payments from authenticated;
grant select (id, booking_id, kind, amount_cents, status, created_at, updated_at, technician_id, customer_id,
              application_fee_cents, refunded_cents, parent_payment_id, reason, failure_message, succeeded_at)
  on public.payments to authenticated;
