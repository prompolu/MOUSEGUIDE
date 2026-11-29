-- Stripe link for Pro subscriptions. Written only by the stripe-webhook function (service role).
alter table public.profiles add column stripe_customer_id text unique;
