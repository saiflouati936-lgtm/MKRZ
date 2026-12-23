-- Stories, notifications and admin moderation. Additive only.
create table if not exists public.stories (
 id uuid primary key default gen_random_uuid(),
 user_id uuid not null references auth.users(id) on delete cascade,
 media_url text not null,
 media_type text not null check (media_type in ('image','video')),
 caption text not null default '' check (char_length(caption)<=240),
 created_at timestamptz not null default now(),
 expires_at timestamptz not null default (now()+interval '24 hours')
);
create index if not exists stories_active_created_idx on public.stories(expires_at,created_at desc);
create table if not exists public.story_views (
 story_id uuid not null references public.stories(id) on delete cascade,
 viewer_id uuid not null references auth.users(id) on delete cascade,
 viewed_at timestamptz not null default now(),
 primary key(story_id,viewer_id)
);
create table if not exists public.notifications (
 id uuid primary key default gen_random_uuid(),
 recipient_id uuid not null references auth.users(id) on delete cascade,
 actor_id uuid references auth.users(id) on delete set null,
 kind text not null check(kind in ('post_like','post_comment','direct_message')),
 entity_id uuid,
 message text not null check(char_length(message)<=240),
 created_at timestamptz not null default now(),
 read_at timestamptz
);
create index if not exists notifications_recipient_created_idx on public.notifications(recipient_id,created_at desc);
alter table public.stories enable row level security;
alter table public.story_views enable row level security;
alter table public.notifications enable row level security;
drop policy if exists "Active stories are visible" on public.stories;
create policy "Active stories are visible" on public.stories for select to anon,authenticated using(expires_at>now());
drop policy if exists "Users create own stories" on public.stories;
create policy "Users create own stories" on public.stories for insert to authenticated with check(user_id=auth.uid() and expires_at>now() and expires_at<=now()+interval '24 hours 5 minutes');
drop policy if exists "Users delete own stories" on public.stories;
create policy "Users delete own stories" on public.stories for delete to authenticated using(user_id=auth.uid());
drop policy if exists "Viewers can record own story views" on public.story_views;
create policy "Viewers can record own story views" on public.story_views for insert to authenticated with check(viewer_id=auth.uid() and exists(select 1 from public.stories s where s.id=story_id and s.expires_at>now()));
drop policy if exists "Users can view story view records" on public.story_views;
create policy "Users can view story view records" on public.story_views for select to authenticated using(viewer_id=auth.uid() or exists(select 1 from public.stories s where s.id=story_id and s.user_id=auth.uid()));
drop policy if exists "Users view own notifications" on public.notifications;
create policy "Users view own notifications" on public.notifications for select to authenticated using(recipient_id=auth.uid());
drop policy if exists "Users mark own notifications read" on public.notifications;
create policy "Users mark own notifications read" on public.notifications for update to authenticated using(recipient_id=auth.uid()) with check(recipient_id=auth.uid());
grant select on public.stories to anon,authenticated;
grant insert,delete on public.stories to authenticated;
grant select,insert on public.story_views to authenticated;
grant select,update(read_at) on public.notifications to authenticated;
create or replace function public.is_mkrz_admin()
returns boolean language sql stable security definer set search_path=''
as $$ select exists(select 1 from public.profiles p where p.id=auth.uid() and p.level=8); $$;
revoke all on function public.is_mkrz_admin() from public,anon;
grant execute on function public.is_mkrz_admin() to authenticated;
drop policy if exists "Admins can moderate stories" on public.stories;
create policy "Admins can moderate stories" on public.stories for delete to authenticated using(public.is_mkrz_admin());
drop policy if exists "Admins can moderate story views" on public.story_views;
create policy "Admins can moderate story views" on public.story_views for delete to authenticated using(public.is_mkrz_admin());
create table if not exists public.moderation_audit (
 id bigint generated always as identity primary key,
 admin_id uuid not null references auth.users(id) on delete cascade,
 action text not null check(action in ('delete_post','delete_story')),
 target_id uuid not null,
 created_at timestamptz not null default now()
);
alter table public.moderation_audit enable row level security;
drop policy if exists "Admins view moderation audit" on public.moderation_audit;
create policy "Admins view moderation audit" on public.moderation_audit for select to authenticated using(public.is_mkrz_admin());
drop policy if exists "Admins create moderation audit" on public.moderation_audit;
create policy "Admins create moderation audit" on public.moderation_audit for insert to authenticated with check(admin_id=auth.uid() and public.is_mkrz_admin());
grant select,insert on public.moderation_audit to authenticated;
grant usage,select on sequence public.moderation_audit_id_seq to authenticated;

create or replace function public.mkrz_notify_activity()
returns trigger language plpgsql security definer set search_path=''
as $$
declare recipient uuid; actor uuid; target uuid; note text; typ text;
begin
 if tg_table_name='post_likes' then
  select p.user_id into recipient from public.posts p where p.id=new.post_id;
  actor:=new.user_id;target:=new.post_id;typ:='post_like';note:='liked your post';
 elsif tg_table_name='post_comments' then
  select p.user_id into recipient from public.posts p where p.id=new.post_id;
  actor:=new.user_id;target:=new.post_id;typ:='post_comment';note:='commented on your post';
 elsif tg_table_name='direct_messages' then
  actor:=new.sender_id;target:=new.conversation_id;typ:='direct_message';note:='sent you a private message';
  select cm.user_id into recipient from public.conversation_members cm where cm.conversation_id=new.conversation_id and cm.user_id<>actor limit 1;
 end if;
 if recipient is not null and recipient<>actor then
  insert into public.notifications(recipient_id,actor_id,kind,entity_id,message) values(recipient,actor,typ,target,note);
 end if;
 return new;
end;
$$;
revoke all on function public.mkrz_notify_activity() from public,anon,authenticated;
drop trigger if exists mkrz_notify_post_like on public.post_likes;
create trigger mkrz_notify_post_like after insert on public.post_likes for each row execute function public.mkrz_notify_activity();
drop trigger if exists mkrz_notify_post_comment on public.post_comments;
create trigger mkrz_notify_post_comment after insert on public.post_comments for each row execute function public.mkrz_notify_activity();
drop trigger if exists mkrz_notify_direct_message on public.direct_messages;
create trigger mkrz_notify_direct_message after insert on public.direct_messages for each row execute function public.mkrz_notify_activity();
do $$ begin alter publication supabase_realtime add table public.stories; exception when duplicate_object then null; end $$;
do $$ begin alter publication supabase_realtime add table public.notifications; exception when duplicate_object then null; end $$;
