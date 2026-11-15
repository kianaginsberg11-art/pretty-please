-- Pretty Please · 2100 · new enum values for Phase 2 payments.
-- Kept in their own migration: Postgres can't use a new enum value inside the
-- transaction that adds it.

alter type public.payment_kind add value if not exists 'balance';
alter type public.payment_status add value if not exists 'partially_refunded';
