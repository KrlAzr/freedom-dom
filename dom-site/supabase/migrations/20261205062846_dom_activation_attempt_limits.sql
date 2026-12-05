begin;
create table dom.activation_attempts(identity_key text primary key,attempts integer not null,window_started timestamptz not null);
alter table dom.activation_attempts enable row level security;
revoke all on dom.activation_attempts from public,anon,authenticated;
grant select,insert,update on dom.activation_attempts to service_role;
create or replace function public.dom_orc_whatsapp_v2(p_identity text,p_phone text default null,p_username text default null,p_parent_identity text default null,p_token_hash text default null,p_confirm_call text default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare link dom.activation_codes; a dom.accounts; c dom.call_sessions; linked_uid uuid; attempt_count integer;
begin
 if p_identity !~ '^(phone:[1-9][0-9]{7,14}|bsuid:[A-Za-z0-9._:-]{3,150})$' then raise exception 'Invalid WhatsApp identity'; end if;
 if p_phone is not null and p_phone !~ '^[1-9][0-9]{7,14}$' then raise exception 'Invalid phone'; end if;
 perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('dom-identity:'||p_identity,0));
 select uid into linked_uid from dom.accounts where whatsapp_identity=p_identity;
 if linked_uid is null and p_phone is not null then
  select uid into linked_uid from dom.accounts where whatsapp_phone=p_phone and whatsapp_identity='phone:'||p_phone;
 end if;
 if p_token_hash is not null then
  insert into dom.activation_attempts(identity_key,attempts,window_started) values(p_identity,1,now())
  on conflict(identity_key) do update set
   attempts=case when dom.activation_attempts.window_started<now()-interval '20 minutes' then 1 else dom.activation_attempts.attempts+1 end,
   window_started=case when dom.activation_attempts.window_started<now()-interval '20 minutes' then now() else dom.activation_attempts.window_started end
  returning attempts into attempt_count;
  if attempt_count>10 then return jsonb_build_object('status','invalid_code','message','Too many activation attempts. Please wait 20 minutes before trying again.'); end if;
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
