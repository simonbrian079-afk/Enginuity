CREATE TABLE IF NOT EXISTS enginuity_history (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  query TEXT NOT NULL,
  result JSONB NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

ALTER TABLE enginuity_history ENABLE ROW LEVEL SECURITY;

CREATE POLICY "select_history" ON enginuity_history
  FOR SELECT TO anon USING (true);

CREATE POLICY "insert_history" ON enginuity_history
  FOR INSERT TO anon WITH CHECK (true);

CREATE POLICY "update_history" ON enginuity_history
  FOR UPDATE TO anon USING (true) WITH CHECK (true);

CREATE POLICY "delete_history" ON enginuity_history
  FOR DELETE TO anon USING (true);
