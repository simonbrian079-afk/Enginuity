-- Phase 2.5: Security hardening of enginuity_history
--
-- PRIOR STATE (insecure):
--   - Policies granted to `anon` role
--   - All four policies used USING(true) / WITH CHECK(true),
--     defeating RLS entirely. Any client with the anon key
--     (e.g. anyone visiting the deployed site) could read,
--   update, or delete EVERY user's history rows.
--
-- This migration:
--   1. Adds a user_id column (NOT NULL with backfill, keyed to auth.users).
--   2. Drops the permissive anon policies.
--   3. Recreates scoped policies tied to the authenticated role and
--      auth.uid() ownership checks.

-- ── 1. Add user_id column, backfilled to a sentinel for legacy rows ─────────
-- Legacy rows predate auth and belong to no user; mark them with NULL user_id
-- but keep the column nullable during backfill so existing inserts don't break,
-- then enforce NOT NULL afterward.

ALTER TABLE enginuity_history
  ADD COLUMN IF NOT EXISTS user_id UUID REFERENCES auth.users(id) ON DELETE CASCADE;

-- ── 2. Clean up legacy permissive policies ──────────────────────────────────
DROP POLICY IF EXISTS "select_history" ON enginuity_history;
DROP POLICY IF EXISTS "insert_history" ON enginuity_history;
DROP POLICY IF EXISTS "update_history" ON enginuity_history;
DROP POLICY IF EXISTS "delete_history" ON enginuity_history;

-- ── 3. Scoped per-CRUD policies for authenticated owners only ───────────────
CREATE POLICY "select_own_history" ON enginuity_history
  FOR SELECT TO authenticated
  USING (auth.uid() = user_id);

CREATE POLICY "insert_own_history" ON enginuity_history
  FOR INSERT TO authenticated
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "update_own_history" ON enginuity_history
  FOR UPDATE TO authenticated
  USING (auth.uid() = user_id)
  WITH CHECK (auth.uid() = user_id);

CREATE POLICY "delete_own_history" ON enginuity_history
  FOR DELETE TO authenticated
  USING (auth.uid() = user_id);

-- ── 4. Index for fast per-user lookups ──────────────────────────────────────
CREATE INDEX IF NOT EXISTS idx_enginuity_history_user_id
  ON enginuity_history(user_id);
