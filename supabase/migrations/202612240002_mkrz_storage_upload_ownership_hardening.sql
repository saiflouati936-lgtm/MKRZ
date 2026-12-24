-- Enforce ownership on avatar and media object uploads.
ALTER POLICY avatars_own_write ON storage.objects TO authenticated
  WITH CHECK (
    bucket_id = 'avatars'
    AND (select auth.uid()) IS NOT NULL
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

ALTER POLICY avatars_own_update ON storage.objects TO authenticated
  USING (
    bucket_id = 'avatars'
    AND (select auth.uid()) IS NOT NULL
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  )
  WITH CHECK (
    bucket_id = 'avatars'
    AND (select auth.uid()) IS NOT NULL
    AND (storage.foldername(name))[1] = (select auth.uid())::text
  );

ALTER POLICY media_authenticated_upload ON storage.objects TO authenticated
  WITH CHECK (
    bucket_id = 'media'
    AND (select auth.uid()) IS NOT NULL
    AND (
      (storage.foldername(name))[1] = (select auth.uid())::text
      OR (
        (storage.foldername(name))[1] IN ('posts', 'stories')
        AND (storage.foldername(name))[2] = (select auth.uid())::text
      )
    )
  );

ALTER POLICY media_admin_delete ON storage.objects TO authenticated
  USING (bucket_id = 'media' AND public.is_mkrz_admin());
