# MKRZ Social Platform Roadmap

## Safety rules
- Keep the existing `main` branch and all current pages working.
- Develop on `feature/social-platform-foundation`; do not deploy directly to production.
- Do not drop, truncate, rename, or overwrite existing tables, buckets, or user data.
- Use additive, reversible SQL migrations and enable RLS on every new exposed table.
- Never put a Supabase service-role key in browser code.
- Preserve the existing gallery, crew, authentication, public chat, reactions, comments, levels, and storage buckets.

## Baseline audit (2026-12-23)
- Repository: `saiflouati936-lgtm/MKRZ`, default branch `main`.
- Supabase project: `iqhmgefdshmeozcdtrah` (ACTIVE_HEALTHY).
- Existing row counts: profiles 5; uploads 30; messages 26; comments 3; reactions 17.
- Existing public storage buckets: `media`, `avatars`.
- Existing app has authentication, public real-time chat, media reactions/comments, crew/levels, and an admin dashboard.
- Existing chat is a public room, not private one-to-one conversations.

## Implementation phases

### 0. Security and compatibility gate
- Review/fix profile self-update permissions so users cannot self-assign level or points.
- Restrict execution of privileged SECURITY DEFINER RPCs to the intended role and retain explicit admin checks.
- Preserve the current admin level-8 workflow.
- Verify existing auth, uploads, chat, comments, reactions, and level updates before adding social features.
- Review Supabase security advisor findings, including mutable search_path and publicly executable SECURITY DEFINER functions.

### 1. Posts
- Add new `posts`, `post_likes`, and `post_comments` tables; do not repurpose existing `comments` or `reactions`.
- Support text posts and optional media references, chronological feed, likes, comments, and author/admin moderation.
- Validate content length and media ownership; use RLS for all operations.

### 2. Private chat
- Add `conversations`, `conversation_members`, and `direct_messages`.
- Keep existing `messages` as the public chat room.
- Only conversation members may read or send messages; only recipients can update read status.
- Add real-time subscriptions scoped to authorized conversations.

### 3. Stories
- Add `stories` and `story_views`.
- Store media in a dedicated path under the existing `media` bucket (or a new bucket only if needed after checking storage policy/limits).
- Stories expire after 24 hours through query filtering; do not delete media automatically until retention behavior is reviewed.
- Track views with owner/member-safe RLS.

### 4. Notifications
- Add `notifications` with recipient-only read access and safe update rules.
- Create notifications for private messages, post likes/comments, and story events.
- Use database triggers or narrowly scoped RPCs; do not allow clients to create arbitrary notifications for other users.
- Add unread counts and real-time updates.

### 5. Admin
- Extend the existing dashboard instead of replacing it.
- Add reports/moderation queues, post/story/message moderation, and audit events.
- Keep admin authorization enforced by database RLS/RPC checks, not only by hiding UI.
- Avoid destructive admin actions without confirmation and audit logging.

## Verification before release
- Run the build and lint checks.
- Test signed-out and signed-in states, author ownership, non-admin/admin behavior, and cross-user access denial.
- Test real-time updates and mobile layout.
- Compare existing table/bucket counts and test current features after each migration.
- Merge/deploy only after all checks pass.
