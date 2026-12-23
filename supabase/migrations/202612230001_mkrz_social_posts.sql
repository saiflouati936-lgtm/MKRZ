-- MKRZ social feed foundation. Additive only: existing tables and rows are untouched.
create table if not exists public.posts (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references public.profiles(id) on delete cascade,
  content text not null default '',
  media_url text,
  media_type text,
  created_at timestamptz not null default now(),
  constraint posts_content_length check (char_length(content) <= 3000),
  constraint posts_content_or_media check (char_length(btrim(content)) > 0 or media_url is not null),
  constraint posts_media_type_check check (media_type is null or media_type in ('image','video'))
);
create index if not exists posts_created_at_idx on public.posts (created_at desc);
create index if not exists posts_user_id_idx on public.posts (user_id, created_at desc);
create table if not exists public.post_likes (
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  created_at timestamptz not null default now(),
  primary key (post_id, user_id)
);
create index if not exists post_likes_user_idx on public.post_likes(user_id);
create table if not exists public.post_comments (
  id uuid primary key default gen_random_uuid(),
  post_id uuid not null references public.posts(id) on delete cascade,
  user_id uuid not null references public.profiles(id) on delete cascade,
  content text not null check (char_length(btrim(content)) between 1 and 500),
  created_at timestamptz not null default now()
);
create index if not exists post_comments_post_created_idx on public.post_comments(post_id, created_at);

alter table public.posts enable row level security;
alter table public.post_likes enable row level security;
alter table public.post_comments enable row level security;

create policy posts_read_all on public.posts for select to anon, authenticated using (true);
create policy posts_insert_own on public.posts for insert to authenticated with check (auth.uid() = user_id);
create policy posts_update_own_or_admin on public.posts for update to authenticated
using (auth.uid() = user_id or exists(select 1 from public.profiles p where p.id=auth.uid() and p.level=8))
with check (auth.uid() = user_id or exists(select 1 from public.profiles p where p.id=auth.uid() and p.level=8));
create policy posts_delete_own_or_admin on public.posts for delete to authenticated
using (auth.uid() = user_id or exists(select 1 from public.profiles p where p.id=auth.uid() and p.level=8));

create policy post_likes_read_all on public.post_likes for select to anon, authenticated using (true);
create policy post_likes_insert_own on public.post_likes for insert to authenticated with check (auth.uid() = user_id);
create policy post_likes_delete_own on public.post_likes for delete to authenticated using (auth.uid() = user_id);

create policy post_comments_read_all on public.post_comments for select to anon, authenticated using (true);
create policy post_comments_insert_own on public.post_comments for insert to authenticated with check (auth.uid() = user_id);
create policy post_comments_delete_own_or_admin on public.post_comments for delete to authenticated
using (auth.uid() = user_id or exists(select 1 from public.profiles p where p.id=auth.uid() and p.level=8));

do $$
begin
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='posts') then
    alter publication supabase_realtime add table public.posts;
  end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='post_likes') then
    alter publication supabase_realtime add table public.post_likes;
  end if;
  if not exists(select 1 from pg_publication_tables where pubname='supabase_realtime' and schemaname='public' and tablename='post_comments') then
    alter publication supabase_realtime add table public.post_comments;
  end if;
end $$;
