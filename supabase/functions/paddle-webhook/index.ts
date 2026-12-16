// Paddle calls this when a subscription starts, changes or ends; it switches the user's plan.
// Deployed with verify_jwt = false: Paddle's signature is the authentication.
import { createClient } from 'npm:@supabase/supabase-js@2.119.2';
import { customerOf, planFor } from './plan.ts';
import { openSubscriptions, paddleApi, verifySignature } from '../_shared/paddle.ts';

const key = Deno.env.get('PADDLE_API_KEY')?.trim();
// The dashboard kept a trailing space in the name the first time it was saved: accept either spelling.
const secret = Deno.env.get('PADDLE_WEBHOOK_SECRET')?.trim() || Deno.env.get('PADDLE_WEBHOOK_SECRET ')?.trim();
const api = key ? paddleApi(key, Deno.env.get('PADDLE_ENV')?.trim() === 'sandbox') : null; // null until the Paddle secrets are set
const admin = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!);

Deno.serve(async (req) => {
  if (req.method !== 'POST') return new Response('method', { status: 405 });
  if (!api || !secret) return new Response('billing not configured', { status: 503 });
  const body = await req.text();
  if (!(await verifySignature(body, req.headers.get('Paddle-Signature') ?? '', secret))) return new Response('bad signature', { status: 400 });

  let event;
  try { event = JSON.parse(body); } catch { return new Response('bad body', { status: 400 }); }
  const customer = customerOf(event);
  if (!customer) return new Response('ignored');
  try {
    const subs = await openSubscriptions(api, customer);
    const plan = planFor(subs.map((s) => ({ status: s.status, prices: s.items.map((i) => i.price.id) })), Deno.env.get('PADDLE_PRICE_MAX')?.trim(), Deno.env.get('PADDLE_PRICE_PLUS')?.trim());
    // The customer id is saved before checkout opens (billing), so it already names the user.
    const { error } = await admin.from('profiles').update({ plan }).eq('paddle_customer_id', customer);
    if (error) throw error;
  } catch (e) {
    console.error('plan update failed', (e as Error).message);
    return new Response('retry later', { status: 500 }); // Paddle retries
  }
  return new Response('ok');
});
