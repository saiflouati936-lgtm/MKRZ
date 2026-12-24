-- MKRZ security and performance hardening. No rows or Storage objects are deleted.
REVOKE ALL ON FUNCTION public.handle_new_user() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkrz_on_new_message() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.mkrz_on_new_upload() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.rls_auto_enable() FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.set_member_level(uuid, integer) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_member_level(uuid, integer) TO authenticated;
ALTER FUNCTION public.handle_new_user() SET search_path = '';
ALTER FUNCTION public.mkrz_on_new_message() SET search_path = '';
ALTER FUNCTION public.mkrz_on_new_upload() SET search_path = '';
ALTER FUNCTION public.set_member_level(uuid, integer) SET search_path = '';
ALTER FUNCTION public.mkrz_level_for_points(integer) SET search_path = pg_catalog;

DROP POLICY IF EXISTS "Users delete own stories" ON public.stories;
DROP POLICY IF EXISTS "Admins can moderate stories" ON public.stories;
CREATE POLICY "Owners and admins delete stories"
  ON public.stories FOR DELETE TO authenticated
  USING (user_id = (select auth.uid()) OR public.is_mkrz_admin());

ALTER POLICY comments_delete_own_or_king ON public.comments TO authenticated;
ALTER POLICY comments_insert_own ON public.comments TO authenticated;
ALTER POLICY last_seen_insert_own ON public.last_seen TO authenticated;
ALTER POLICY last_seen_select_own ON public.last_seen TO authenticated;
ALTER POLICY last_seen_update_own ON public.last_seen TO authenticated;
ALTER POLICY messages_delete_admin ON public.messages TO authenticated;
ALTER POLICY messages_insert_own ON public.messages TO authenticated;
ALTER POLICY messages_select_authenticated ON public.messages TO authenticated;
ALTER POLICY profiles_update_self ON public.profiles TO authenticated;
ALTER POLICY reactions_delete_own ON public.reactions TO authenticated;
ALTER POLICY reactions_update_own ON public.reactions TO authenticated;
ALTER POLICY reactions_upsert_own ON public.reactions TO authenticated;
ALTER POLICY uploads_insert_own ON public.uploads TO authenticated;

DO $$
DECLARE p record; stmt text; q text; c text;
BEGIN
  FOR p IN
    SELECT schemaname, tablename, policyname, qual, with_check
    FROM pg_policies
    WHERE schemaname = 'public'
      AND (coalesce(qual, '') LIKE '%auth.uid()%'
        OR coalesce(with_check, '') LIKE '%auth.uid()%'
        OR coalesce(qual, '') LIKE '%auth.role()%'
        OR coalesce(with_check, '') LIKE '%auth.role()%')
  LOOP
    q := p.qual;
    c := p.with_check;
    IF q IS NOT NULL AND q NOT LIKE '%(select auth.uid())%' THEN
      q := replace(q, 'auth.uid()', '(select auth.uid())');
    END IF;
    IF c IS NOT NULL AND c NOT LIKE '%(select auth.uid())%' THEN
      c := replace(c, 'auth.uid()', '(select auth.uid())');
    END IF;
    IF q IS NOT NULL AND q NOT LIKE '%(select auth.role())%' THEN
      q := replace(q, 'auth.role()', '(select auth.role())');
    END IF;
    IF c IS NOT NULL AND c NOT LIKE '%(select auth.role())%' THEN
      c := replace(c, 'auth.role()', '(select auth.role())');
    END IF;
    stmt := format('ALTER POLICY %I ON %I.%I', p.policyname, p.schemaname, p.tablename);
    IF q IS NOT NULL THEN stmt := stmt || format(' USING (%s)', q); END IF;
    IF c IS NOT NULL THEN stmt := stmt || format(' WITH CHECK (%s)', c); END IF;
    EXECUTE stmt;
  END LOOP;
END $$;

CREATE INDEX IF NOT EXISTS comments_user_id_idx ON public.comments(user_id);
CREATE INDEX IF NOT EXISTS conversations_created_by_idx ON public.conversations(created_by);
CREATE INDEX IF NOT EXISTS direct_messages_sender_id_idx ON public.direct_messages(sender_id);
CREATE INDEX IF NOT EXISTS messages_user_id_idx ON public.messages(user_id);
CREATE INDEX IF NOT EXISTS moderation_audit_admin_id_idx ON public.moderation_audit(admin_id);
CREATE INDEX IF NOT EXISTS notifications_actor_id_idx ON public.notifications(actor_id);
CREATE INDEX IF NOT EXISTS post_comments_user_id_idx ON public.post_comments(user_id);
CREATE INDEX IF NOT EXISTS reactions_user_id_idx ON public.reactions(user_id);
CREATE INDEX IF NOT EXISTS stories_user_id_idx ON public.stories(user_id);
CREATE INDEX IF NOT EXISTS story_views_viewer_id_idx ON public.story_views(viewer_id);
CREATE INDEX IF NOT EXISTS uploads_user_id_idx ON public.uploads(user_id);
