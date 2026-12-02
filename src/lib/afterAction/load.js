import { supabase } from '../supabase';
import { getLocalDateKey, parseDbTimestamp } from '../dateFormatter';
import { LOOK_BACK_DAYS, PLAN_TOOLS } from './model';

/**
 * The plans the After-action review's drop-down offers (the Friday pack, part 5): the person's finished plans of the
 * tools in PLAN_TOOLS made in the last 30 days, newest first, a few columns. [{ id, title, tool_type, day }]
 */
export async function loadRecentPlans(userId, now = new Date()) {
  const since = new Date(now.getTime() - LOOK_BACK_DAYS * 86400000).toISOString();
  const { data, error } = await supabase.from('decisions').select('id, title, tool_type, status, draft, created_at')
    .eq('user_id', userId).in('tool_type', Object.keys(PLAN_TOOLS)).gte('created_at', since)
    .order('created_at', { ascending: false }).limit(30);
  if (error) throw error;
  return (data || [])
    .filter((d) => !(d.draft || d.status === 'draft'))
    .map((d) => ({ id: d.id, title: d.title || '', tool_type: d.tool_type, day: getLocalDateKey(parseDbTimestamp(d.created_at)) }));
}
