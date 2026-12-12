import { supabase, type SolveResult } from './supabase';

export type UsageSource = 'engine' | 'ai';
const KEY = 'enginuity-usage-v1';

/** Did the program solve it exactly, or did the AI write the answer? */
export function sourceOf(s: SolveResult | undefined): UsageSource {
  const t = s?.circuit_type ?? '';
  if (s?.items?.length) return 'ai';
  if (t.startsWith('AI Reasoning') && !t.includes('computed')) return 'ai';
  return 'engine';
}

/** Counts one answered question: on this device, and (best effort) in the database for the signed-in student. */
export async function recordUsage(solution: SolveResult | undefined): Promise<void> {
  const source = sourceOf(solution);
  try {
    const tally = JSON.parse(localStorage.getItem(KEY) ?? '{}') as Record<string, number>;
    tally[source] = (tally[source] ?? 0) + 1;
    localStorage.setItem(KEY, JSON.stringify(tally));
  } catch { /* storage blocked: the count is optional */ }
  try {
    const { data } = await supabase.auth.getUser();
    if (!data.user) return;
    await supabase.from('enginuity_usage').insert([{ user_id: data.user.id, source, kind: (solution?.circuit_type ?? '').slice(0, 60) || null }]);
  } catch { /* the table may not exist yet: nothing breaks */ }
}

/** How many of this student's recent questions the program answered itself. */
export async function getUsageSummary(days = 30): Promise<{ engine: number; ai: number } | null> {
  try {
    const since = new Date(Date.now() - days * 86400000).toISOString();
    const { data, error } = await supabase.from('enginuity_usage').select('source').gte('created_at', since).limit(2000);
    if (error || !data) return null;
    return { engine: data.filter((r) => r.source === 'engine').length, ai: data.filter((r) => r.source === 'ai').length };
  } catch {
    return null;
  }
}
