import { serve } from "https://deno.land/std@0.168.0/http/server.ts"
import { createClient } from 'https://esm.sh/@supabase/supabase-js@2'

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

const corsHeaders = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
}

serve(async (req) => {
  // Handle CORS
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: corsHeaders })
  }

  try {
    // Get authorization token from request
    const authHeader = req.headers.get('authorization')
    if (!authHeader) {
      return new Response(
        JSON.stringify({ error: 'Missing authorization header' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Create Supabase client with service role key for admin operations
    const supabaseAdmin = createClient(
      Deno.env.get('SUPABASE_URL') || '',
      projectKey('SUPABASE_SECRET_KEYS', 'SUPABASE_SERVICE_ROLE_KEY')
    )

    // Get the user making the request
    const token = authHeader.replace('Bearer ', '')
    const { data: { user }, error: userError } = await supabaseAdmin.auth.getUser(token)

    if (userError || !user) {
      return new Response(
        JSON.stringify({ error: 'Unauthorized' }),
        { status: 401, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // A portal plan that still takes money is cancelled first (paid plans, migration 085): deleting the account can't
    // reach Stripe, so the subscription would carry on charging someone with no account. A plan already cancelling,
    // or cancelled, takes nothing more. A plan still being paid for (incomplete: a 3-D Secure step open) counts as running
    // too (the Part 5 break-it tester). Before 085 the table has no such rows, so nothing is refused. A plan whose webhook
    // arrives only after the account has gone is ended at Stripe by the webhook itself (src/lib/billing/plans.js).
    const { data: running } = await supabaseAdmin.from('portal_subscriptions').select('id')
      .eq('user_id', user.id).eq('source', 'self').in('status', ['active', 'past_due', 'trialing', 'incomplete', 'unpaid']).limit(1)
    if (running && running.length) {
      return new Response(
        JSON.stringify({ error: 'plan_running' }),
        { status: 409, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    // Delete the user from auth.users
    const { error: deleteError } = await supabaseAdmin.auth.admin.deleteUser(user.id)

    if (deleteError) {
      console.error('Error deleting auth user:', deleteError)
      return new Response(
        JSON.stringify({ error: 'Failed to delete user' }),
        { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
      )
    }

    return new Response(
      JSON.stringify({ success: true, message: 'User deleted successfully' }),
      { status: 200, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  } catch (error) {
    console.error('Unexpected error:', error)
    return new Response(
      JSON.stringify({ error: 'Internal server error' }),
      { status: 500, headers: { ...corsHeaders, 'Content-Type': 'application/json' } }
    )
  }
})
