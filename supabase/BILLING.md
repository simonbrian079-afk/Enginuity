# Billing engine: how to run it

Everything below is configuration in the database. Nothing needs a deploy to change.

## Switches (table `app_config`)
| key | values | meaning |
|---|---|---|
| `billing_engine` | `off`, `observe`, `enforce` | off: old counter. observe: record every AI call, never refuse. enforce: refuse at the plan limit |
| `checkout_enabled` | `true`, `false` | payments stay closed until true |
| `quota_timezone` | e.g. `"Africa/Nairobi"` | when daily and monthly allowances reset |
| `past_due_grace_days` | number | days of access after a failed renewal |
| `ai_unit_weights` | JSON | units charged per kind of AI call |
| `usd_kes_rate` | number or null | needed before cost estimates are calculated |

Example: `update public.app_config set value = '"enforce"' where key = 'billing_engine';`

## Prices and allowances (table `plans`)
Change `price_kes`, `period_days` and the `limits` JSON. Rows with `is_hypothesis = true` are placeholders.

## Real cost per call
Add rows to `model_cost_registry` (price per million tokens, currency USD or KES) and set `usd_kes_rate`.
Each AI call then stores its tokens and an estimated cost in `ai_usage_events`.

## Secrets (Supabase secrets)
`PAYSTACK_SECRET_KEY` (use the test key first), `SITE_URL`. Existing: `ADMIN_EMAILS`, `QUOTA_FAIL_CLOSED`.

## Paystack setup
Webhook URL: `https://<project-ref>.supabase.co/functions/v1/paystack-webhook` (Paystack dashboard, Settings, API keys and webhooks).
The webhook function is deployed with JWT verification off; the signature is its authentication.

## Refunds (always a decision for the founder)
After approving and refunding in the Paystack dashboard, record it:
`select public.mark_refunded('paystack', '<reference>', 'your name');`

## Roles
`insert into public.profiles (user_id, role) values ('<user id>', 'admin');` makes a user unlimited. Roles are never set from the browser.