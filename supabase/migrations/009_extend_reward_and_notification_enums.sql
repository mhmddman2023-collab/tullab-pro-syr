-- TULLAB PRO | طلاب برو
-- Migration 009: Extend Reward & Notification Enums (STEP 1 OF 2)
--
-- IMPORTANT:
-- * MUST BE EXECUTED AND COMMITTED *BEFORE* Migration 010.
-- * PostgreSQL does not allow safely referencing newly added enum values inside
--   indexes or functions within the same transaction in which they are added.
-- * Safe, idempotent, additive-only migration for MANUAL execution in the
--   Supabase SQL Editor. DO NOT execute automatically.
-- * Does NOT modify any existing rows, tables, RLS policies, or QR tables/RPCs.

alter type public.point_tx_type add value if not exists 'purchase_reward';
alter type public.notification_type add value if not exists 'purchase';
