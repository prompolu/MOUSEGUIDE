-- Billing moves from Stripe to Paddle (Stripe doesn't take Moroccan businesses). No Stripe customer was ever saved.
alter table public.profiles rename column stripe_customer_id to paddle_customer_id;
