-- Pretty Please · 0700 · row level security
-- Every table has RLS on. No policy = no access for anon/authenticated.
-- Service-role (server) code bypasses RLS and must do its own checks.

do $$
declare t text;
begin
  for t in select tablename from pg_tables where schemaname = 'public' loop
    execute format('alter table public.%I enable row level security', t);
  end loop;
end $$;

-- Hide emails from the API entirely; people read their own from the auth session.
revoke select on public.users from anon, authenticated;
grant select (id, first_name, last_name, email_verified_at, adult_confirmed_at, terms_accepted_at,
              college_id, active_role, avatar_path, onboarding_done_at, deleted_at, created_at, updated_at)
  on public.users to authenticated;
-- Reviewer notes are for staff only.
revoke select on public.verification_records from anon, authenticated;
grant select (id, technician_id, user_id, kind, result, credential_id, decided_at)
  on public.verification_records to authenticated;

-- Small helper: is the caller a participant of this technician profile?
create or replace function public.owns_technician(p_technician_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.technician_profiles where id = p_technician_id and user_id = auth.uid());
$$;

create or replace function public.technician_is_public(p_technician_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.technician_profiles where id = p_technician_id and approval_status = 'approved');
$$;

-- Accounts ------------------------------------------------------------------------------

create policy colleges_read on public.colleges for select using (is_active or public.is_admin());
create policy colleges_admin on public.colleges for all using (public.is_admin()) with check (public.is_admin());

create policy users_self_read on public.users for select to authenticated
  using (id = auth.uid() or public.is_staff()
         -- Booking and conversation counterparts can see each other's names.
         or exists (select 1 from public.bookings b
                     where (b.customer_id = users.id and public.owns_technician(b.technician_id))
                        or (b.customer_id = auth.uid() and b.technician_id in
                              (select tp.id from public.technician_profiles tp where tp.user_id = users.id)))
         or exists (select 1 from public.conversations c
                     where (c.customer_id = users.id and public.owns_technician(c.technician_id))));
create policy users_self_update on public.users for update to authenticated
  using (id = auth.uid()) with check (id = auth.uid());

-- Users may give themselves the customer or technician role; staff roles are server-only.
create policy user_roles_read on public.user_roles for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy user_roles_self_insert on public.user_roles for insert to authenticated
  with check (user_id = auth.uid() and role in ('customer', 'technician') and granted_by is null);

create policy customer_profiles_self on public.customer_profiles for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy cancellation_policies_read on public.cancellation_policies for select using (true);

create policy technician_profiles_read on public.technician_profiles for select
  using (approval_status = 'approved' or user_id = auth.uid() or public.is_staff());
create policy technician_profiles_insert on public.technician_profiles for insert to authenticated
  with check (user_id = auth.uid() and public.has_role('technician'));
create policy technician_profiles_update on public.technician_profiles for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

create policy student_verifications_read on public.student_verifications for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

-- Catalog (acceptance test I: owners only) ---------------------------------------------------

create policy categories_read on public.service_categories for select using (is_active or public.is_admin());
create policy categories_admin on public.service_categories for all using (public.is_admin()) with check (public.is_admin());

create policy services_read on public.services for select
  using ((is_active and archived_at is null and public.technician_is_public(technician_id))
         or public.owns_technician(technician_id) or public.is_staff());
create policy services_owner_write on public.services for all to authenticated
  using (public.owns_technician(technician_id)) with check (public.owns_technician(technician_id));

create policy addons_read on public.service_addons for select
  using (exists (select 1 from public.services s where s.id = service_id));  -- inherits services_read
create policy addons_owner_write on public.service_addons for all to authenticated
  using (exists (select 1 from public.services s where s.id = service_id and public.owns_technician(s.technician_id)))
  with check (exists (select 1 from public.services s where s.id = service_id and public.owns_technician(s.technician_id)));

create policy portfolio_read on public.portfolio_items for select
  using ((moderation_status = 'approved' and public.technician_is_public(technician_id))
         or public.owns_technician(technician_id) or public.is_staff());
create policy portfolio_owner_write on public.portfolio_items for all to authenticated
  using (public.owns_technician(technician_id)) with check (public.owns_technician(technician_id));

create policy portfolio_images_read on public.portfolio_images for select
  using (exists (select 1 from public.portfolio_items p where p.id = portfolio_item_id));
create policy portfolio_images_owner_write on public.portfolio_images for all to authenticated
  using (exists (select 1 from public.portfolio_items p where p.id = portfolio_item_id and public.owns_technician(p.technician_id)))
  with check (exists (select 1 from public.portfolio_items p where p.id = portfolio_item_id and public.owns_technician(p.technician_id)));

create policy social_links_read on public.social_links for select
  using (public.technician_is_public(technician_id) or public.owns_technician(technician_id) or public.is_staff());
create policy social_links_owner_write on public.social_links for all to authenticated
  using (public.owns_technician(technician_id)) with check (public.owns_technician(technician_id));

create policy locations_read on public.service_locations for select
  using ((is_active and public.technician_is_public(technician_id)) or public.owns_technician(technician_id) or public.is_staff());
create policy locations_owner_write on public.service_locations for all to authenticated
  using (public.owns_technician(technician_id)) with check (public.owns_technician(technician_id));

-- Exact address: the owner, or a customer with a confirmed booking at that location.
create policy private_addresses_read on public.private_addresses for select to authenticated
  using (
    exists (select 1 from public.service_locations l where l.id = location_id and public.owns_technician(l.technician_id))
    or exists (select 1 from public.bookings b
                where b.location_id = private_addresses.location_id
                  and b.customer_id = auth.uid()
                  and b.status in ('confirmed', 'cancellation_requested'))
  );
create policy private_addresses_owner_write on public.private_addresses for all to authenticated
  using (exists (select 1 from public.service_locations l where l.id = location_id and public.owns_technician(l.technician_id)))
  with check (exists (select 1 from public.service_locations l where l.id = location_id and public.owns_technician(l.technician_id)));

-- Trust & safety --------------------------------------------------------------------------

create policy credentials_read on public.credentials for select
  using ((is_public and status in ('self_reported', 'verified') and public.technician_is_public(technician_id))
         or public.owns_technician(technician_id) or public.is_staff());
create policy credentials_owner_write on public.credentials for all to authenticated
  using (public.owns_technician(technician_id)) with check (public.owns_technician(technician_id));
-- Columns that must not reach the public API.
revoke select on public.credentials from anon;
grant select (id, technician_id, kind, title, license_type, issuing_authority, expires_on, scope, status, is_public, created_at)
  on public.credentials to anon;

create policy verification_records_read on public.verification_records for select to authenticated
  using (user_id = auth.uid() or public.is_staff());

create policy technician_status_events_read on public.technician_status_events for select to authenticated
  using (public.owns_technician(technician_id) or public.is_staff());

create policy reports_insert on public.reports for insert to authenticated
  with check (reporter_id = auth.uid() and status = 'open' and resolved_by is null and public.is_email_verified());
create policy reports_read on public.reports for select to authenticated
  using (reporter_id = auth.uid() or public.is_staff());
create policy reports_staff_update on public.reports for update to authenticated
  using (public.is_staff()) with check (public.is_staff());

create policy audit_read on public.admin_audit_logs for select to authenticated using (public.is_admin());

-- Scheduling & bookings -------------------------------------------------------------------
-- Public availability is served only through a slots function (milestone 7).

create policy availability_rules_owner on public.availability_rules for all to authenticated
  using (public.owns_technician(technician_id) or public.is_staff())
  with check (public.owns_technician(technician_id));
create policy availability_exceptions_owner on public.availability_exceptions for all to authenticated
  using (public.owns_technician(technician_id) or public.is_staff())
  with check (public.owns_technician(technician_id));
create policy external_busy_owner on public.external_busy_blocks for select to authenticated
  using (public.owns_technician(technician_id));

-- Reads for the two participants. No direct writes: bookings change only through
-- booking functions (milestone 8), which run as definer and set pp.actor.
create policy bookings_participants_read on public.bookings for select to authenticated
  using (customer_id = auth.uid() or public.owns_technician(technician_id) or public.is_staff());
create policy booking_events_read on public.booking_events for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_id));

-- Messaging (acceptance test G) -------------------------------------------------------------

create policy conversations_participants on public.conversations for select to authenticated
  using (customer_id = auth.uid() or public.owns_technician(technician_id));
create policy conversations_customer_start on public.conversations for insert to authenticated
  with check (customer_id = auth.uid() and public.is_email_verified()
              and public.technician_is_public(technician_id) and not public.owns_technician(technician_id));

create policy messages_participants_read on public.messages for select to authenticated
  using (exists (select 1 from public.conversations c where c.id = conversation_id));  -- inherits conversation policy
create policy messages_participants_send on public.messages for insert to authenticated
  with check (sender_id = auth.uid() and exists (select 1 from public.conversations c where c.id = conversation_id));

create policy conversation_reads_self on public.conversation_reads for all to authenticated
  using (user_id = auth.uid())
  with check (user_id = auth.uid() and exists (select 1 from public.conversations c where c.id = conversation_id));

create policy user_blocks_self on public.user_blocks for all to authenticated
  using (blocker_id = auth.uid()) with check (blocker_id = auth.uid());

-- Reviews ------------------------------------------------------------------------------------
-- The base table is private to the reviewer and staff; everyone else reads the
-- public_reviews view, which never exposes who wrote an anonymous review.

create policy reviews_own on public.reviews for select to authenticated
  using (customer_id = auth.uid() or public.is_staff());
create policy reviews_insert on public.reviews for insert to authenticated
  with check (customer_id = auth.uid());
create policy reviews_edit on public.reviews for update to authenticated
  using (customer_id = auth.uid() or public.is_staff())
  with check (customer_id = auth.uid() or public.is_staff());

create or replace function public.review_is_published(p_review_id uuid)
returns boolean
language sql
stable
security definer
set search_path = public
as $$
  select exists (select 1 from public.reviews where id = p_review_id and status = 'published');
$$;

create policy review_photos_read on public.review_photos for select
  using (public.review_is_published(review_id)
         or exists (select 1 from public.reviews r where r.id = review_id));
create policy review_photos_write on public.review_photos for all to authenticated
  using (exists (select 1 from public.reviews r where r.id = review_id and r.customer_id = auth.uid()))
  with check (exists (select 1 from public.reviews r where r.id = review_id and r.customer_id = auth.uid()));

create policy customer_ratings_staff_read on public.customer_ratings for select to authenticated
  using (public.is_staff());
create policy customer_ratings_insert on public.customer_ratings for insert to authenticated
  with check (public.owns_technician(technician_id));

-- Engagement ---------------------------------------------------------------------------------

create policy favorites_self on public.favorites for all to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());
create policy follows_self on public.follows for all to authenticated
  using (follower_id = auth.uid()) with check (follower_id = auth.uid());

create policy notifications_self_read on public.notifications for select to authenticated
  using (user_id = auth.uid());
create policy notifications_self_mark_read on public.notifications for update to authenticated
  using (user_id = auth.uid()) with check (user_id = auth.uid());

-- Money ----------------------------------------------------------------------------------------

create policy payments_read on public.payments for select to authenticated
  using (exists (select 1 from public.bookings b where b.id = booking_id));
create policy subscriptions_read on public.subscriptions for select to authenticated
  using (user_id = auth.uid() or public.is_admin());
create policy trial_grants_read on public.trial_grants for select to authenticated
  using (user_id = auth.uid() or public.is_admin());

-- Settings & analytics ---------------------------------------------------------------------------

create policy settings_public_read on public.platform_settings for select
  using (is_public or public.is_admin());

create policy analytics_insert on public.analytics_events for insert
  with check ((user_id is null or user_id = auth.uid()) and is_synthetic = false);
create policy analytics_admin_read on public.analytics_events for select to authenticated
  using (public.is_admin());
