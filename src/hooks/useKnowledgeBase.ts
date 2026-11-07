import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';

export interface KnowledgeEntity {
  id: string;
  type: 'Formula' | 'Law' | 'Theory';
  discipline: string;
  topic: string | null;
  title: string;
  content: string;
  expression: string | null;
  variables: Array<{ symbol: string; definition: string }>;
  constraints: string[];
}

const CACHE_PREFIX = 'enginuity_kb_v3_';

export function useKnowledgeBase(selectedDiscipline: string = 'All', searchQuery: string = '') {
  const [entities, setEntities] = useState<KnowledgeEntity[]>([]);
  const [loading, setLoading] = useState(true);
  const [isSyncing, setIsSyncing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let isMounted = true;
    const normDiscipline = selectedDiscipline || 'All';
    const normSearch = searchQuery.trim().toLowerCase();
    const cacheKey = `${CACHE_PREFIX}${normDiscipline}_${normSearch}`;

    // Read local cache instantly
    const cachedItem = localStorage.getItem(cacheKey);
    let hasValidCache = false;

    if (cachedItem) {
      try {
        const parsed = JSON.parse(cachedItem);
        if (Array.isArray(parsed.data)) {
          setEntities(parsed.data);
          setLoading(false);
          hasValidCache = true;
        }
      } catch (e) {
        localStorage.removeItem(cacheKey);
      }
    }

    if (!hasValidCache) {
      setLoading(true);
    }

    setIsSyncing(true);
    setError(null);

    async function syncWithSupabase() {
      try {
        let query = supabase.from('knowledge_entities').select('*');

        if (normDiscipline !== 'All') {
          query = query.eq('discipline', normDiscipline);
        }

        if (normSearch !== '') {
          // Remove apostrophes and special characters for flexible word matching
          const cleanQuery = normSearch.replace(/['’]/g, '');
          const words = cleanQuery.split(/\s+/).filter((w) => w.length > 0);

          // Build flexible search filters across fields
          const conditions = words.flatMap((word) => [
            `title.ilike.%${word}%`,
            `content.ilike.%${word}%`,
            `topic.ilike.%${word}%`,
            `discipline.ilike.%${word}%`,
          ]);

          query = query.or(conditions.join(','));
        }

        const { data, error: fetchError } = await query.order('title', { ascending: true });

        if (fetchError) throw fetchError;

        if (isMounted && data) {
          setEntities(data);
          localStorage.setItem(cacheKey, JSON.stringify({ timestamp: Date.now(), data }));
        }
      } catch (err: any) {
        console.error('Error syncing knowledge base:', err.message);
        if (isMounted && !hasValidCache) {
          setError(err.message);
        }
      } finally {
        if (isMounted) {
          setLoading(false);
          setIsSyncing(false);
        }
      }
    }

    syncWithSupabase();

    return () => {
      isMounted = false;
    };
  }, [selectedDiscipline, searchQuery]);

  return { entities, loading, isSyncing, error };
}