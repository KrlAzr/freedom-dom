# Dom
Node 24 service for a single Kapso WhatsApp number. Workers and hirers use separate chats. GPT-Live discovery uses an optional browser call. Spoken details become a draft for confirmation over WhatsApp.

## Start
1. Install dependencies with npm install. Copy .env.example to .env. Set DATABASE_URL to the target Supabase Postgres connection string with TLS, and PUBLIC_ORIGIN to the service’s public HTTPS origin. Configure the other credentials using the hosting provider’s secrets. Use an OpenAI project with GPT-Live access.
2. Run npm run migrate against the confirmed project. This installs pgvector and creates the private dom schema. Run npm start as one persistent Node process behind HTTPS, with WebSocket egress to OpenAI. Use a single service instance for this demo.
3. Validate first on a test number. Configure a Kapso phone-level v2 webhook at /kapso for whatsapp.message.received. Set the associated signing secret in the service. Switch Dom’s inbound automation only after verifying an inbound reply, a browser call and a returned recap on the test number.
4. Open /dashboard with the configured dashboard token. It displays counts, match reasons and delivery states. OpenAI agent traces are in the OpenAI project dashboard. Configure tracing of sensitive data according to your deployment requirements.

## Demo
Message Dom from two WhatsApp accounts. Describe a skill by voice and a compatible job by text. Review each recap, correct it if needed, then reply CONFIRM. Reply YES and the match code from each chat to exchange numbers. Reply NO and the code to decline. Only send demo messages to participating accounts. For this demo both people should have messaged Dom within the past 24 hours. The service queues outbound text until that person's chat window is open.

npm test uses local SQLite with deterministic model outputs. It covers consent, duplicate inbound delivery and matching in either arrival order. Local tests do not call paid providers. Production uses pgvector for shortlist retrieval.
An ambiguous outbound delivery stays in sending or review. Check the Kapso inbox before retrying it. After five failed processing attempts an inbound item is flagged with done=-1. Inspect the provider error, then reset attempts, retry_at and done for that item.

## Local Mac microphone test

Use the existing Instinct Memory project (`dmixgotaymyavdvwrlnu`); its `dom` schema is already installed. Do not run migrations for this test.

1. Put a valid `OPENAI_API_KEY` and the project's TLS Postgres `DATABASE_URL` in `.env`. For an IPv4 connection, use the **session pooler** connection string from the project's Connect dialog. Keep `.env` private. The local launcher prefers its values over inherited shell variables.
2. Run `npm ci`, then `npm run start:local`.
3. Open http://localhost:3000/call in Chrome or Safari on the Mac. Press **Start voice chat** and allow microphone access. Speak a skill or hiring need, town, timing, and rate. Press **End call** and wait for **Profile draft saved in Supabase** and the displayed draft.

Local mode binds to loopback, creates a separate `local:<uuid>` test identity per call, processes only that call's inbox event, and creates no WhatsApp outbox messages. It does not register a webhook, claim other inbox jobs, or change the active Kapso workflow. Drafts remain in `dom.people.memory` under `draft`; they do not activate listings or matching. This makes the plain `/call` link reusable for local testing. Production continues to require a single-use invitation.

The server waits for GPT-Live's `session.closed` before finalizing. If the connection drops first, captured speech is retained and the browser marks finalization as unconfirmed. Empty calls do not manufacture profiles. Keep the server running while drafts are processing. Active call status is in memory; a server restart loses that status.

`npm test` covers call-end ordering, late transcript fragments, replay deduplication, empty calls, disconnects, invitation retries, and WhatsApp isolation using a fake provider and SQLite. `npm run test:live` explicitly opens and closes a short paid GPT-Live session; it verifies provider connectivity, not microphone audio or Supabase persistence.

The current local configuration uses `dom_local_voice_20261205` on Instinct Memory's session pooler. This role can select, insert, and update only `dom.people`, `dom.invitations`, and `dom.inbox`. It cannot queue WhatsApp messages or publish listings. Its generated password stays in the ignored, mode-600 `.env`. The bundled public `supabase-ca.crt` comes from Supabase's dashboard certificate URL and is used with `sslmode=verify-full`.

With the server running and Chrome installed, `npm run test:browser` generates a macOS spoken fixture, sends it through a real browser WebRTC call, clicks **End call**, and asserts that Supabase returned a finalized worker draft containing Rawang, a skill, and RM120. It uses real OpenAI services and writes the result and screenshot under ignored `artifacts/`. It never records your microphone. For a manual call, wait for **Dom is listening** before speaking.
