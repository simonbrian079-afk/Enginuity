import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export interface HistoryEntry {
  id?: string;
  user_id?: string;
  query: string;
  result: SolveResult;
  created_at?: string;
}

export interface SolveResult {
  interpretation: string;
  formula: string;
  steps: string[];
  answer: string;
  insight: string;
  graph?: GraphData;
  circuit_type?: string;
}

export interface GraphData {
  type: 'rc_charging' | 'voltage_time' | 'current_time';
  label: string;
  data: { t: number; value: number }[];
  xLabel: string;
  yLabel: string;
  unit: string;
}

export async function saveHistory(entry: Omit<HistoryEntry, 'id' | 'created_at'>) {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) {
    console.error('saveHistory aborted: no authenticated user');
    return;
  }
  const { error } = await supabase
    .from('enginuity_history')
    .insert([{ ...entry, user_id: userId }]);
  if (error) console.error('History save error:', error);
}

export async function getHistory(): Promise<HistoryEntry[]> {
  const { data, error } = await supabase
    .from('enginuity_history')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);
  if (error) {
    console.error('History load error:', error);
    return [];
  }
  return data ?? [];
}
