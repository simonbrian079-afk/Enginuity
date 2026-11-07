import { createClient } from '@supabase/supabase-js';
import * as dotenv from 'dotenv';
import path from 'path';

import { FORMULA_DATABASE } from '../src/data/formulas/index.ts';

dotenv.config({ path: path.resolve(process.cwd(), '.env.local') });

const supabaseUrl = process.env.VITE_SUPABASE_URL || process.env.SUPABASE_URL;
const supabaseServiceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;

if (!supabaseUrl || !supabaseServiceKey) {
  console.error('Error: Missing VITE_SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY in .env.local');
  process.exit(1);
}

const supabase = createClient(supabaseUrl, supabaseServiceKey);

async function reuploadAllData() {
  console.log(`Clearing existing records and syncing ${FORMULA_DATABASE.length} entities...`);

  // Clear existing entries to prevent duplication
  const { error: deleteError } = await supabase.from('knowledge_entities').delete().neq('id', '00000000-0000-0000-0000-000000000000');
  if (deleteError) {
    console.warn('Warning when clearing table:', deleteError.message);
  }

  const formattedRecords = FORMULA_DATABASE.map((item: any) => ({
    type: item.type || 'Formula',
    discipline: item.discipline || item.subject || item.category || 'General Engineering',
    topic: item.topic || item.subtopic || item.category || null,
    title: item.title || item.name,
    content: item.content || item.description || '',
    expression: item.expression || item.formula || item.latex || null,
    variables: item.variables || [],
    constraints: item.constraints || item.applications || [],
  }));

  const BATCH_SIZE = 50;
  let totalUploaded = 0;

  for (let i = 0; i < formattedRecords.length; i += BATCH_SIZE) {
    const chunk = formattedRecords.slice(i, i + BATCH_SIZE);

    const { data, error } = await supabase
      .from('knowledge_entities')
      .insert(chunk)
      .select('id');

    if (error) {
      console.error(`Batch ${Math.floor(i / BATCH_SIZE) + 1} failed:`, error.message);
    } else {
      totalUploaded += data ? data.length : 0;
      console.log(`Uploaded batch ${Math.floor(i / BATCH_SIZE) + 1} (${totalUploaded}/${FORMULA_DATABASE.length})`);
    }
  }

  console.log(`\nRe-sync complete. ${totalUploaded} records available in Supabase.`);
}

reuploadAllData();