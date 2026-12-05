begin;
alter table dom.accounts add column whatsapp_identity text unique;
alter table dom.accounts add column whatsapp_username text;
alter table dom.accounts add column whatsapp_parent_identity text;
update dom.accounts set whatsapp_identity='phone:'||whatsapp_phone where whatsapp_phone is not null;
create or replace function public.dom_orc_account(p_action text,p_uid uuid,p_data jsonb default '{}'::jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare u record; a dom.accounts; c dom.call_sessions; code text;
begin
 select id,email,email_confirmed_at into u from auth.users where id=p_uid and deleted_at is null;
 if not found then raise exception 'Account unavailable'; end if;
 insert into dom.accounts(uid,email) values(u.id,lower(u.email)) on conflict(uid) do update set email=excluded.email;
 select * into a from dom.accounts where uid=p_uid for update;
 if p_action='provision' then return jsonb_build_object('uid',a.uid); end if;
 if u.email_confirmed_at is null then raise exception 'Confirm your email before continuing'; end if;
 if p_action='status' then
  select * into c from dom.call_sessions where uid=p_uid and draft is not null order by created_at desc limit 1;
  return jsonb_build_object('uid',a.uid,'email',a.email,'phone',a.whatsapp_phone,'whatsappUsername',a.whatsapp_username,'activated',a.activated_at is not null,'draft',c.draft,'callId',c.provider_id,'confirmed',c.confirmed_at is not null);
 elsif p_action='activation' then
  if a.activated_at is not null then raise exception 'WhatsApp already activated'; end if;
  if (select count(*) from dom.activation_codes where uid=p_uid and expires_at>now()-interval '40 minutes')>=10 then raise exception 'Too many activation requests. Try again later'; end if;
  code:=p_data->>'hash';
  if code !~ '^[a-f0-9]{64}$' then raise exception 'Invalid activation code'; end if;
  update dom.activation_codes set consumed_at=now() where uid=p_uid and consumed_at is null;
  insert into dom.activation_codes(token_hash,uid,expires_at) values(code,p_uid,now()+interval '20 minutes');
  return jsonb_build_object('expiresIn',1200);
 elsif p_action='reserve' then
  if a.activated_at is null then raise exception 'Activate Dom on WhatsApp before calling'; end if;
  if exists(select 1 from dom.call_sessions where uid=p_uid and finished_at is null and created_at>now()-interval '4 minutes') then raise exception 'A call is already in progress. Please wait a few minutes'; end if;
  if (select count(*) from dom.call_sessions where uid=p_uid and created_at>now()-interval '1 day')>=20 then raise exception 'Daily call limit reached'; end if;
  insert into dom.call_sessions(id,uid) values((p_data->>'reservation')::uuid,p_uid);
  return '{}'::jsonb;
 elsif p_action='register' then
  if p_data->>'callId' !~ '^live_[A-Za-z0-9_-]{10,150}$' then raise exception 'Invalid call'; end if;
  update dom.call_sessions set provider_id=p_data->>'callId' where id=(p_data->>'reservation')::uuid and uid=p_uid and provider_id is null and finished_at is null;
  if not found then raise exception 'Call reservation missing'; end if;
  return '{}'::jsonb;
 elsif p_action='release' then
  update dom.call_sessions set finished_at=now() where id=(p_data->>'reservation')::uuid and uid=p_uid and provider_id is null;
  return '{}'::jsonb;
 elsif p_action='end' then
  update dom.call_sessions set finished_at=coalesce(finished_at,now()) where provider_id=p_data->>'callId' and uid=p_uid;
  return '{}'::jsonb;
 elsif p_action in ('draft','finish','confirm') then
  select * into c from dom.call_sessions where provider_id=p_data->>'callId' and uid=p_uid for update;
  if not found then raise exception 'Call does not belong to this account'; end if;
  if p_action='draft' then return c.draft; end if;
  if p_action='confirm' then
   if c.draft is null then raise exception 'No draft to confirm'; end if;
   update dom.call_sessions set confirmed_at=coalesce(confirmed_at,now()) where id=c.id;
   return c.draft;
  end if;
  if c.draft is not null then return c.draft; end if;
  if length(coalesce(p_data->>'transcript',''))>30000 then raise exception 'Transcript too long'; end if;
  if jsonb_typeof(p_data->'draft')<>'object' or p_data->'draft'->>'kind' not in ('worker','job') then raise exception 'Invalid draft'; end if;
  update dom.call_sessions set transcript=p_data->>'transcript',draft=p_data->'draft',finished_at=now() where id=c.id;
  return p_data->'draft';
 end if;
 raise exception 'Unknown ORC action';
end;
$$;


create or replace function public.dom_orc_whatsapp_v2(p_identity text,p_phone text default null,p_username text default null,p_parent_identity text default null,p_token_hash text default null,p_confirm_call text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare link dom.activation_codes; a dom.accounts; c dom.call_sessions; linked_uid uuid;
begin
 if p_identity !~ '^(phone:[1-9][0-9]{7,14}|bsuid:[A-Za-z0-9._:-]{3,150})$' then raise exception 'Invalid WhatsApp identity'; end if;
 if p_phone is not null and p_phone !~ '^[1-9][0-9]{7,14}$' then raise exception 'Invalid phone'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('dom-identity:'||p_identity,0));
 select uid into linked_uid from dom.accounts where whatsapp_identity=p_identity;
 if linked_uid is null and p_phone is not null then
  select uid into linked_uid from dom.accounts where whatsapp_phone=p_phone and whatsapp_identity='phone:'||p_phone;
 end if;
 if p_token_hash is not null then
  select * into link from dom.activation_codes where token_hash=p_token_hash for update;
  if not found or link.expires_at<now() or (link.consumed_at is not null and link.uid is distinct from linked_uid) then
   return jsonb_build_object('status','invalid_code','message','This activation code expired or has already been used. Generate a new code on FreeDom.');
  end if;
  select * into a from dom.accounts where uid=link.uid for update;
  if (linked_uid is not null and linked_uid<>a.uid) or (a.whatsapp_identity is not null and a.whatsapp_identity<>p_identity and not(a.whatsapp_identity='phone:'||coalesce(p_phone,''))) or exists(select 1 from dom.accounts where whatsapp_phone=p_phone and uid<>a.uid) then
   return jsonb_build_object('status','conflict','message','This WhatsApp identity or account is already linked. Sign in to the original account.');
  end if;
  if not exists(select 1 from auth.users where id=a.uid and email_confirmed_at is not null and deleted_at is null) then raise exception 'Verified account required'; end if;
  update dom.accounts set whatsapp_identity=p_identity,whatsapp_phone=coalesce(p_phone,whatsapp_phone),whatsapp_username=left(p_username,100),whatsapp_parent_identity=left(p_parent_identity,150),activated_at=coalesce(activated_at,now()) where uid=a.uid;
  update dom.activation_codes set consumed_at=now() where token_hash=p_token_hash;
 else
  if linked_uid is null then return jsonb_build_object('status','unlinked'); end if;
  select * into a from dom.accounts where uid=linked_uid for update;
  update dom.accounts set whatsapp_identity=p_identity,whatsapp_username=coalesce(left(p_username,100),whatsapp_username),whatsapp_parent_identity=coalesce(left(p_parent_identity,150),whatsapp_parent_identity) where uid=a.uid;
 end if;
 select * into c from dom.call_sessions where uid=a.uid and draft is not null order by created_at desc limit 1;
 if p_confirm_call is not null then
  if c.provider_id is distinct from p_confirm_call or c.draft is null then raise exception 'Draft changed. Review the latest draft first'; end if;
  update dom.call_sessions set confirmed_at=coalesce(confirmed_at,now()) where id=c.id;
  c.confirmed_at:=now();
 end if;
 return jsonb_build_object('status','linked','uid',a.uid,'draft',c.draft,'callId',c.provider_id,'confirmed',c.confirmed_at is not null,'callUrl','https://dom-voice-discovery.khairulazri-sha.chatgpt.site');
end;
$$;
revoke all on function public.dom_orc_whatsapp_v2(text,text,text,text,text,text) from public,anon,authenticated;
grant execute on function public.dom_orc_whatsapp_v2(text,text,text,text,text,text) to service_role;
commit;
