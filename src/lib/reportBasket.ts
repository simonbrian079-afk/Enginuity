// A small shelf shared by the Studios and the Lab Report: "Add to report" puts a picture here, the report picks it up.
export interface Figure { id: string; kind: 'circuit' | 'graph'; url: string; width: number; height: number; caption: string; at: number }

const KEY = 'enginuity-report-basket-v1';
const MAX = 6;
const listeners = new Set<() => void>();

export function basket(): Figure[] {
  try { const v = JSON.parse(window.localStorage.getItem(KEY) ?? '[]'); return Array.isArray(v) ? v : []; } catch { return []; }
}
function save(items: Figure[]): boolean {
  try { window.localStorage.setItem(KEY, JSON.stringify(items.slice(0, MAX))); listeners.forEach((l) => l()); return true; } catch { return false; }
}
export function addFigure(f: Omit<Figure, 'id' | 'at'>): boolean {
  return save([{ ...f, id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`, at: Date.now() }, ...basket()]);
}
export const removeFigure = (id: string) => void save(basket().filter((f) => f.id !== id));
export function subscribe(fn: () => void): () => void { listeners.add(fn); return () => { listeners.delete(fn); }; }
