-- Private one-to-one messaging. Additive only; public chat table is untouched.
create table if not exists public.conversations (
  id uuid primary key default gen_random_uuid(),
  created_by uuid not null references auth.users(id) on delete cascade,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
create table if not exists public.conversation_members (
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  user_id uuid not null references auth.users(id) on delete cascade,
  joined_at timestamptz not null default now(),
  primary key (conversation_id, user_id)
);
create table if not exists public.direct_messages (
  id uuid primary key default gen_random_uuid(),
  conversation_id uuid not null references public.conversations(id) on delete cascade,
  sender_id uuid not null references auth.users(id) on delete cascade,
  body text not null check (char_length(trim(body)) between 1 and 4000),
  created_at timestamptz not null default now()
);
create index if not exists conversation_members_user_idx on public.conversation_members(user_id, conversation_id);
create index if not exists direct_messages_conversation_created_idx on public.direct_messages(conversation_id, created_at desc);
alter table public.conversations enable row level security;
alter table public.conversation_members enable row level security;
alter table public.direct_messages enable row level security;

create or replace function public.is_conversation_member(target_conversation_id uuid)
returns boolean language sql stable security definer set search_path = ''
as $$
  select exists (select 1 from public.conversation_members cm
    where cm.conversation_id = target_conversation_id and cm.user_id = auth.uid());
$$;
revoke all on function public.is_conversation_member(uuid) from public, anon;
grant execute on function public.is_conversation_member(uuid) to authenticated;

create or replace function public.create_direct_conversation(other_user_id uuid)
returns uuid language plpgsql security definer set search_path = ''
as $$
declare
  current_user_id uuid := auth.uid();
  conversation_uuid uuid;
begin
  if current_user_id is null then raise exception 'Authentication required'; end if;
  if other_user_id is null or other_user_id = current_user_id then raise exception 'Choose another user'; end if;
  if not exists (select 1 from public.profiles p where p.id = other_user_id) then raise exception 'User not found'; end if;
  select c.id into conversation_uuid
  from public.conversations c
  join public.conversation_members a on a.conversation_id = c.id and a.user_id = current_user_id
  join public.conversation_members b on b.conversation_id = c.id and b.user_id = other_user_id
  where (select count(*) from public.conversation_members x where x.conversation_id = c.id) = 2
  limit 1;
  if conversation_uuid is not null then return conversation_uuid; end if;
  insert into public.conversations(created_by) values (current_user_id) returning id into conversation_uuid;
  insert into public.conversation_members(conversation_id,user_id)
    values (conversation_uuid,current_user_id),(conversation_uuid,other_user_id);
  return conversation_uuid;
end;
$$;
revoke all on function public.create_direct_conversation(uuid) from public, anon;
grant execute on function public.create_direct_conversation(uuid) to authenticated;

drop policy if exists "Members can view their conversations" on public.conversations;
create policy "Members can view their conversations" on public.conversations for select to authenticated
using (public.is_conversation_member(id));
drop policy if exists "Users can view memberships in their conversations" on public.conversation_members;
create policy "Users can view memberships in their conversations" on public.conversation_members for select to authenticated
using (public.is_conversation_member(conversation_id));
drop policy if exists "Members can view direct messages" on public.direct_messages;
create policy "Members can view direct messages" on public.direct_messages for select to authenticated
using (public.is_conversation_member(conversation_id));
drop policy if exists "Members can send direct messages" on public.direct_messages;
create policy "Members can send direct messages" on public.direct_messages for insert to authenticated
with check (sender_id = auth.uid() and public.is_conversation_member(conversation_id));

grant select on public.conversations, public.conversation_members, public.direct_messages to authenticated;
grant insert on public.direct_messages to authenticated;
do $$ begin
  alter publication supabase_realtime add table public.direct_messages;
exception when duplicate_object then null;
end $$;
