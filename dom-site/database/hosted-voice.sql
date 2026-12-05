-- Only the private Site's server credential can call this function.
create or replace function public.dom_site_voice_draft(p_call_id text, p_transcript text default null, p_draft jsonb default null)
returns jsonb language plpgsql security invoker set search_path = '' as $$
declare saved jsonb;
begin
  if p_call_id !~ '^live_[A-Za-z0-9_-]{10,150}$' then raise exception 'Invalid call'; end if;
  perform pg_catalog.pg_advisory_xact_lock(pg_catalog.hashtextextended('dom-site:' || p_call_id, 0));
  select memory::jsonb->'draft' into saved from dom.people where phone='site:' || p_call_id;
  if saved is not null then return saved; end if;
  if p_transcript is null or p_draft is null then return null; end if;
  if length(p_transcript)>30000 or length(trim(p_transcript))=0 or jsonb_typeof(p_draft)<>'object' or p_draft->>'kind' not in ('worker','job') then raise exception 'Invalid draft'; end if;
  insert into dom.people(phone,memory,last_seen) values('site:'||p_call_id,jsonb_build_object('draft',p_draft,'history',jsonb_build_array(jsonb_build_object('user',p_transcript,'dom','Voice draft ready for review.')))::text,0);
  insert into dom.inbox(id,phone,body,source,created,done) values('voice:'||p_call_id,'site:'||p_call_id,p_transcript,'voice',(extract(epoch from now())*1000)::bigint,1);
  return p_draft;
end;
$$;
revoke all on function public.dom_site_voice_draft(text,text,jsonb) from public, anon, authenticated;
grant execute on function public.dom_site_voice_draft(text,text,jsonb) to service_role;
grant usage on schema dom to service_role;
grant select, insert on dom.people, dom.inbox to service_role;
