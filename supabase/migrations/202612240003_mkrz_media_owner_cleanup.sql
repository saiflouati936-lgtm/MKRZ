-- Allow users to remove only media stored in their own upload folders.
-- Admins retain moderation deletion rights.
DROP POLICY IF EXISTS media_admin_delete ON storage.objects;
DROP POLICY IF EXISTS media_owner_or_admin_delete ON storage.objects;
CREATE POLICY media_owner_or_admin_delete ON storage.objects
  FOR DELETE TO authenticated
  USING (
    bucket_id = 'media'
    AND (
      (
        (select auth.uid()) IS NOT NULL
        AND (
          (storage.foldername(name))[1] = (select auth.uid())::text
          OR (
            (storage.foldername(name))[1] IN ('posts', 'stories')
            AND (storage.foldername(name))[2] = (select auth.uid())::text
          )
        )
      )
      OR public.is_mkrz_admin()
    )
  );
