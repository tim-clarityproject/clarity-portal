// Fathom's webhook, "New meeting content ready" (Phase 6c; migration 080). Fathom sends it when one of Tim's recordings
// has been processed. The signature is checked with the secret Fathom gave when the webhook was made (Supabase's
// function secret FATHOM_WEBHOOK_SECRET; Tim adds it himself), then the meeting goes to fathom_take() with the
// service key. Nothing is logged.
//
// Deploy (Tim): supabase functions deploy fathom-webhook --no-verify-jwt --project-ref <ref>; or Dashboard, Edge
// Functions, Deploy a new function, named fathom-webhook, pasting this file and ../_shared/fathom.js and
// ../_shared/fathomIntake.js, with "Verify JWT" switched OFF (Fathom signs its own deliveries and sends no sign-in).
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2';
import { handleFathom } from '../_shared/fathomIntake.js';

// Supabase's own keys for this function (follow-up 13): the new-style key Supabase provides (SUPABASE_SECRET_KEYS or
// SUPABASE_PUBLISHABLE_KEYS, a JSON list by name, "default" first) when there is one, else the older JWT-style key
// (SUPABASE_SERVICE_ROLE_KEY, SUPABASE_ANON_KEY). Works whichever style the project uses, and keeps working if the
// older keys are switched off.
function projectKey(list: string, older: string): string {
  try {
    const keys = JSON.parse(Deno.env.get(list) || '{}');
    const key = (keys && (keys.default || Object.values(keys)[0])) || '';
    if (typeof key === 'string' && key) return key;
  } catch { /* not set, or not JSON: the older key below */ }
  return Deno.env.get(older) || '';
}

const server = createClient(Deno.env.get('SUPABASE_URL') || '', projectKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY'), {
  auth: { persistSession: false, autoRefreshToken: false },
});

Deno.serve((req) => handleFathom(req, {
  secret: (Deno.env.get('FATHOM_WEBHOOK_SECRET') || '').trim(),
  takeMeeting: async (webhookId: string, meeting: unknown) => {
    const { data, error } = await server.rpc('fathom_take', { p_webhook_id: webhookId, p_meeting: meeting });
    if (error) throw new Error('database');
    return data;
  },
}));
