async function handler(request, env) {
  const body = await request.json();
  const context = body.execution_context?.context || {};
  const system = body.execution_context?.system || {};
  if (context.channel !== 'whatsapp' || system.whatsapp_config?.phone_number_id !== '1294105587127347') {
    return Response.json({ error: 'WhatsApp context required' }, { status: 403 });
  }
  const phone = String(context.phone_number || '').replace(/^\+/, '');
  const bsuid=String(context.whatsapp_business_scoped_user_id || context.contact?.business_scoped_user_id || '');
  const identity=bsuid?'bsuid:'+bsuid:/^[1-9][0-9]{7,14}$/.test(phone)?'phone:'+phone:'';
  if (!identity) return Response.json({vars:{orc:{status:'unavailable'}},error:'Sender identity unavailable. Continue existing onboarding.'});
  // Kapso injects these fields; the model cannot choose the sender, UID or token.
  const messages = body.whatsapp_context?.messages || [];
  let latest = null;
  for (let i = messages.length - 1; i >= 0; i--) {
    if (messages[i].direction === 'inbound') { latest = messages[i]; break; }
  }
  const text = String(latest?.content || (!body.input ? body.execution_context?.vars?.last_user_input : '') || '');
  const legacy = text.match(/\bDOM-([a-f0-9]{32})\b/i);
  const short = text.match(/\bcode\s+is\s+([A-HJ-NP-Z2-9]{4})-([A-HJ-NP-Z2-9]{4})\b/i);
  const code = legacy ? legacy[1] : short ? short[1]+short[2] : null;
  let tokenHash = null;
  if (code) {
    const bytes = new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(code.toLowerCase())));
    tokenHash = '';
    for (const b of bytes) tokenHash += b.toString(16).padStart(2, '0');
  }
  const action = body.input?.action || 'lookup';
  const confirm = action === 'confirm' && /^(yes|confirm|confirmed|betul|ya|sah|setuju)[.!\s]*$/i.test(text.trim());
  if (action === 'confirm' && !confirm) return Response.json({ error: 'Ask the user to reply Confirm after reviewing the latest draft.' });
  let r;
  try { r = await fetch('https://dom-voice-discovery.khairulazri-sha.chatgpt.site/api/orc/whatsapp', {
    method: 'POST', headers: { Authorization: 'Bearer ' + env.DOM_ORC_BRIDGE_SECRET, 'Content-Type': 'application/json' },
    body: JSON.stringify({ identity: identity, phone: phone || null, username: context.whatsapp_username || null, parentIdentity: context.whatsapp_parent_business_scoped_user_id || null, tokenHash: tokenHash, confirmCall: confirm ? body.input.callId : null }),
    signal: AbortSignal.timeout(15000)
  }); } catch { return Response.json({ vars: { orc: { status: 'unavailable' } }, error: 'Account service unavailable. Continue existing onboarding without claiming a Supabase save.' }); }
  if (!r.ok) return Response.json({ error: 'Account service unavailable. Continue the existing conversation; do not claim activation or saving succeeded.' });
  const data = await r.json();
  return Response.json({ vars: { orc: data }, ...data });
}
