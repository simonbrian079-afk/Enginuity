import { createClient } from '@supabase/supabase-js';

const supabaseUrl = import.meta.env.VITE_SUPABASE_URL as string;
const supabaseAnonKey = import.meta.env.VITE_SUPABASE_ANON_KEY as string;

if (!supabaseUrl || !supabaseAnonKey) {
  console.error('Supabase configuration error: Missing URL or Anon Key in .env.local');
}

export const supabase = createClient(supabaseUrl, supabaseAnonKey);

export interface HistoryEntry {
  id?: string;
  user_id?: string;
  query: string;
  result: SolveResult;
  created_at?: string;
}

// One question of a paper, with its own full result, so the page can show the answer first
// and the working on request.
export interface PaperItem {
  label: string;
  title: string;
  status: 'pending' | 'done' | 'failed';
  solution?: SolveResult;
}

// A circuit drawing made by the program (an SVG string) with a short caption.
export interface SolveDiagram {
  title: string;
  svg: string;
}

export interface SolveResult {
  interpretation: string;
  formula: string;
  steps: string[];
  answer: string;
  insight: string;
  graph?: GraphData;
  circuit_type?: string;
  items?: PaperItem[];
  diagrams?: SolveDiagram[];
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
    .limit(200);
  if (error) {
    console.error('History load error:', error);
    return [];
  }
  return data ?? [];
}

// Returns null on success, or a reason. "not-allowed" means the table has no delete policy for the signed-in user.
export async function deleteHistory(id: string): Promise<string | null> {
  const { data, error } = await supabase.from('enginuity_history').delete().eq('id', id).select('id');
  if (error) return error.message;
  return data && data.length ? null : 'not-allowed';
}

export async function clearHistory(): Promise<string | null> {
  const { data: userData } = await supabase.auth.getUser();
  const userId = userData.user?.id;
  if (!userId) return 'You are not signed in.';
  const { data, error } = await supabase.from('enginuity_history').delete().eq('user_id', userId).select('id');
  if (error) return error.message;
  return data && data.length ? null : 'not-allowed';
}