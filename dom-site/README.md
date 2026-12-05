# FreeDom onboarding

Public Site: https://dom-voice-discovery.khairulazri-sha.chatgpt.site

Facebook visitors create an email/password account, verify the email sent through Resend, and activate Dom by sending the prefilled WhatsApp message. ORC uses the immutable Supabase Auth UUID as the canonical UID. Email changes do not change it. Supabase project: Instinct Memory (`dmixgotaymyavdvwrlnu`).

## Identity and calls

`dom.accounts` maps the verified Auth UID to one WhatsApp sender. Meta business-scoped IDs are preferred; phone numbers are optional. ORC stores the trusted username and parent identity when present. ORC reads the email from Auth, never from model arguments. Activation codes are random eight-character values (40 bits), with at most 10 attempts per WhatsApp identity per 20 minutes. Legacy 128-bit tokens remain accepted until expiry. Codes are stored as SHA-256 hashes, expire after 20 minutes, and cannot bind a different sender after consumption. Re-delivery from the same sender is idempotent. A number already linked to another account is never reassigned.

The Site stores access/refresh tokens in secure HttpOnly cookies and validates the user with Supabase Auth for each protected operation. Write requests require the Site origin. Calls require activation, reserve a slot before creating the GPT-Live session, and return a signed ticket bound to the UID and provider call ID. Calls last at most three minutes; each account can start at most 20 per day.

Ending a call saves the transcript and an unconfirmed structured draft in `dom.call_sessions`, owned by the same UID. Repeated finish requests return the existing draft without duplicating or replacing it. Browser-supplied transcripts are untrusted drafting input, never permission to publish or message anyone. Interrupted fragments remain in session storage scoped to the UID and can be retried while the one-hour call ticket is valid.

The user can confirm the draft on the Site or ask Dom to review it in WhatsApp, then reply Confirm. Nothing creates a live listing, match, booking or contact release.

## Kapso

The existing active workflow `ff4a6f94-b056-4b59-b12c-c0f500013a3b` and its original inbound trigger remain enabled on `+1 201-510-1452`. An additive function step resolves identity before the existing agent. The agent also refreshes identity/drafts on each message through the `dom_account` tool.

Function `205a057e-1289-419d-b8d9-3bd473c42269` uses `lib/kapso-orc.js`. It takes the sender from Kapso's trusted execution context, not agent arguments. It connects to `/api/orc/whatsapp` using a dedicated bridge credential. Kapso does not hold the Supabase database key. ORC failures return a soft error so the original onboarding can continue without claiming a database save. Existing unlinked WhatsApp users can keep chatting.

`integrations/kapso-workflow.json` records the new graph. `integrations/kapso-workflow.before.json` records the original graph for rollback; fetch the latest graph and lock version before applying any rollback. Never deactivate the inbound trigger for a source rollback.

## Runtime configuration

Site secrets: `OPENAI_API_KEY`, `CALL_SIGNING_SECRET`, `SUPABASE_SECRET_KEY`, `DOM_ORC_BRIDGE_SECRET`.
Site configuration: `SUPABASE_URL`, `SUPABASE_PUBLISHABLE_KEY`.
Kapso function secret: the same `DOM_ORC_BRIDGE_SECRET` only. Rotate it on both sides together, then deploy the Site. The function must remain private (`public_endpoint=false`).

Supabase Auth retains email verification. SMTP uses Resend with sender `FreeDom <dom@stegg.dev>` and a sending-only API key restricted to `stegg.dev`. The exact `/auth/confirm` callback is allowed. Passwords are handled by Supabase Auth and never saved in Dom tables or logs.

SQL is in `supabase/migrations/`; the sender-identity migration adds support for phone-hidden WhatsApp users. New tables use RLS with no client policies deliberately: only the trusted server can access them. RPCs are security invoker, use an empty search path, and are executable only by service_role. Server routes enforce per-user ownership. The old isolated voice-test RPC and records are retained for compatibility.

## Verification

`../dom/test/onboarding.mjs` exercises the deployed Site with Chrome, a synthetic microphone and Resend test email addresses. It covers signup, email confirmation, activation, call completion, duplicate finish, and cross-account rejection. Its hidden stdin protocol avoids putting credentials into shell arguments or files. `../dom/test/site-request.mjs` supports bounded test requests.

Kapso function invocation tests use an explicitly simulated inbound sender; they validate the live function and Site/SQL path without sending WhatsApp messages. A real phone test is still required to verify Meta transport and agent replies on a device. Test evidence lives in `../dom/artifacts/`.

Use the bundled Sites build and source workflow helpers to deploy. Production is a Cloudflare Worker with HTTP connections to Supabase and OpenAI; no localhost server is required.
