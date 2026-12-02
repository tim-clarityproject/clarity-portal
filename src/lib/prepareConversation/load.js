import { supabase } from '../supabase';
import { TOOL_TYPE } from './model';

/**
 * The person's finished Prepare for a difficult conversation plans whose day was in the last week, for Home's "How did
 * it go?" (Draft 6; the Friday pack, part 4). Read by the conversation's own day, never by when the plan was written
 * (the break-it tester: a plan made weeks ahead was never asked about). A few columns.
 * @param {string} today the person's day key; `weekAgo` the day key 8 days before it
 */
export async function loadRecentConversations(userId, today, weekAgo) {
  const { data, error } = await supabase.from('decisions').select('id, tool_type, status, draft, form_data, updated_at')
    .eq('user_id', userId).eq('tool_type', TOOL_TYPE).eq('status', 'completed')
    .gt('form_data->>when_on', weekAgo).lt('form_data->>when_on', today)
    .order('updated_at', { ascending: false }).limit(20);
  if (error) throw error;
  return data || [];
}
