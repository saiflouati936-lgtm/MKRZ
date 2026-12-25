/**
 * MKRZ Live Community Feed
 * Fail-soft data loading: a missing likes/comments/profile lookup must not hide posts.
 */
import { getSupabaseClient } from '../services/supabase.js';
import { escapeHtml, formatRelativeTime, showToast } from '../utils/helpers.js';
import { onAuthChange } from '../services/auth.js';

const client = getSupabaseClient();
let feedChannel = null;
let loading = false;
let refreshQueued = false;
let authListenerRegistered = false;
let lastPostsUserId;

export async function initPosts() {
  if (!authListenerRegistered) {
    authListenerRegistered = true;
    onAuthChange(({ session, ready }) => {
      if (!ready) return;
      const nextUserId = session?.user?.id || null;
      if (lastPostsUserId === undefined) { lastPostsUserId = nextUserId; return; }
      if (nextUserId !== lastPostsUserId) {
        lastPostsUserId = nextUserId;
        const root = document.getElementById('mkrzPosts');
        if (root) refreshFeed(root);
      }
    });
  }

  const { data: { session } } = await client.auth.getSession();
  lastPostsUserId = session?.user?.id || null;
  const root = document.getElementById('mkrzPosts');
  if (!root) return;
  renderShell(root);
  await refreshFeed(root);

  if (feedChannel) await client.removeChannel(feedChannel);
  feedChannel = client.channel('mkrz-social-feed')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'posts' }, () => refreshFeed(root))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'post_likes' }, () => refreshFeed(root))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'post_comments' }, () => refreshFeed(root))
    .subscribe((status) => {
      const indicator = root.querySelector('[data-feed-live]');
      if (indicator) {
        indicator.dataset.state = status === 'SUBSCRIBED' ? 'live' : 'connecting';
        indicator.textContent = status === 'SUBSCRIBED' ? 'LIVE' : 'CONNECTING';
      }
    });
}

function renderShell(root) {
  root.innerHTML = `
    <div class="feed-heading">
      <div><span class="feed-eyebrow">YOUR COMMUNITY</span><h2>Community feed</h2><p>Fresh moments from the people you know.</p></div>
      <span class="feed-live" data-feed-live data-state="connecting">CONNECTING</span>
    </div>
    <form class="post-composer" id="postComposer">
      <div class="composer-top"><span class="composer-avatar" aria-hidden="true">M</span><label class="post-composer-label" for="postContent">Share a moment</label></div>
      <textarea id="postContent" maxlength="3000" placeholder="What's happening?" rows="3"></textarea>
      <div class="composer-preview" id="postPreview" hidden></div>
      <div class="post-composer-actions">
        <label class="post-attach"><span aria-hidden="true">▧</span> Photo or video<input id="postMedia" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm,video/quicktime"></label>
        <span class="post-file-name" id="postFileName">No media selected</span>
        <button class="btn btn-primary" id="publishPost" type="submit">Share post</button>
      </div>
      <p class="post-auth-hint" id="postAuthHint"></p>
    </form>
    <div class="posts-list" id="postsList" aria-live="polite"><div class="posts-loading">Loading your feed…</div></div>`;

  const form = root.querySelector('#postComposer');
  const file = root.querySelector('#postMedia');
  file.addEventListener('change', () => {
    const selected = file.files?.[0];
    root.querySelector('#postFileName').textContent = selected?.name || 'No media selected';
    renderPreview(root, selected);
  });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await publishPost(root);
  });
}

function renderPreview(root, file) {
  const slot = root.querySelector('#postPreview');
  if (!slot) return;
  slot.replaceChildren();
  if (!file) { slot.hidden = true; return; }
  const url = URL.createObjectURL(file);
  const media = document.createElement(file.type.startsWith('video/') ? 'video' : 'img');
  media.src = url;
  if (media.tagName === 'VIDEO') { media.muted = true; media.controls = true; }
  media.alt = 'Selected post preview';
  const clear = document.createElement('button');
  clear.type = 'button'; clear.className = 'preview-remove'; clear.textContent = 'Remove';
  clear.addEventListener('click', () => {
    URL.revokeObjectURL(url);
    root.querySelector('#postMedia').value = '';
    root.querySelector('#postFileName').textContent = 'No media selected';
    slot.hidden = true; slot.replaceChildren();
  });
  slot.append(media, clear); slot.hidden = false;
}

async function refreshFeed(root) {
  if (!root?.isConnected) return;
  if (loading) { refreshQueued = true; return; }
  loading = true;
  const list = root.querySelector('#postsList');
  if (!list) { loading = false; return; }

  try {
    // First load posts only. This is the critical query; optional related data
    // is loaded separately so a relationship/permission issue cannot blank the feed.
    const { data: posts, error: postsError } = await client
      .from('posts')
      .select('id,user_id,content,media_url,media_type,created_at')
      .order('created_at', { ascending: false })
      .limit(40);
    if (postsError) throw postsError;

    const ids = (posts || []).map(post => post.id);
    const userIds = [...new Set((posts || []).map(post => post.user_id).filter(Boolean))];
    let profiles = [], likes = [], comments = [];
    const optionalErrors = [];

    if (userIds.length) {
      const profileResult = await client.from('profiles').select('id,username,avatar_url,level,points').in('id', userIds);
      if (profileResult.error) optionalErrors.push('profiles: ' + profileResult.error.message);
      else profiles = profileResult.data || [];
    }
    if (ids.length) {
      const [likesResult, commentsResult] = await Promise.all([
        client.from('post_likes').select('post_id,user_id').in('post_id', ids),
        client.from('post_comments').select('id,post_id,user_id,content,created_at').in('post_id', ids).order('created_at', { ascending: true })
      ]);
      if (likesResult.error) optionalErrors.push('likes: ' + likesResult.error.message);
      else likes = likesResult.data || [];
      if (commentsResult.error) optionalErrors.push('comments: ' + commentsResult.error.message);
      else comments = commentsResult.data || [];
    }

    const commentUserIds = [...new Set(comments.map(comment => comment.user_id).filter(id => id && !userIds.includes(id)))];
    if (commentUserIds.length) {
      const extraProfiles = await client.from('profiles').select('id,username,avatar_url').in('id', commentUserIds);
      if (extraProfiles.error) optionalErrors.push('comment profiles: ' + extraProfiles.error.message);
      else profiles.push(...(extraProfiles.data || []));
    }

    if (optionalErrors.length) console.warn('MKRZ feed optional data:', optionalErrors);

    const profileMap = new Map(profiles.map(profile => [profile.id, profile]));
    const commentsByPost = new Map();
    comments.forEach(comment => {
      if (!commentsByPost.has(comment.post_id)) commentsByPost.set(comment.post_id, []);
      commentsByPost.get(comment.post_id).push({
        ...comment,
        profiles: profileMap.get(comment.user_id) || null
      });
    });
    const likeCounts = new Map();
    const likedByMe = new Set();
    const { data: sessionData } = await client.auth.getSession();
    const userId = sessionData.session?.user?.id || null;
    likes.forEach(like => {
      likeCounts.set(like.post_id, (likeCounts.get(like.post_id) || 0) + 1);
      if (userId && like.user_id === userId) likedByMe.add(like.post_id);
    });

    const textarea = root.querySelector('#postContent');
    const publish = root.querySelector('#publishPost');
    const mediaInput = root.querySelector('#postMedia');
    const hint = root.querySelector('#postAuthHint');
    if (textarea && publish && mediaInput && hint) {
      textarea.disabled = !userId; publish.disabled = !userId; mediaInput.disabled = !userId;
      hint.textContent = userId ? 'Be kind. Your moment belongs here.' : 'Sign in to publish, like or comment.';
    }

    list.replaceChildren();
    if (!posts?.length) {
      list.innerHTML = '<div class="posts-empty"><strong>Your feed starts here.</strong><span>Share something or visit the crew to discover people.</span><a class="btn btn-secondary" href="friends.html">Discover members</a></div>';
    } else {
      posts.forEach(post => {
        list.appendChild(renderPost({
          ...post,
          profiles: profileMap.get(post.user_id) || null
        }, {
          liked: likedByMe.has(post.id),
          likes: likeCounts.get(post.id) || 0,
          comments: commentsByPost.get(post.id) || [],
          userId
        }));
      });
      const targetId = decodeURIComponent(window.location.hash.slice(1));
      if (targetId.startsWith('post-')) requestAnimationFrame(() => document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    }
  } catch (error) {
    console.error('MKRZ feed primary query failed:', error);
    list.innerHTML = `<div class="posts-empty posts-error"><strong>The feed couldn’t connect.</strong><span>${escapeHtml(error.message || 'Please try again.')}</span><button type="button" class="btn btn-primary" id="retryPosts">Try again</button></div>`;
    root.querySelector('#retryPosts')?.addEventListener('click', () => refreshFeed(root), { once: true });
  } finally {
    loading = false;
    if (refreshQueued && root.isConnected) {
      refreshQueued = false;
      queueMicrotask(() => refreshFeed(root));
    }
  }
}

function renderPost(post, state) {
  const profile = post.profiles || {};
  const name = profile.username || 'MKRZ Member';
  const avatar = profile.avatar_url
    ? `<img src="${escapeHtml(profile.avatar_url)}" alt="" loading="lazy">`
    : escapeHtml(name.slice(0, 1).toUpperCase());
  const card = document.createElement('article');
  card.className = 'post-card';
  card.dataset.postId = post.id;
  card.id = 'post-' + post.id;

  const media = post.media_url
    ? (post.media_type === 'video'
      ? `<video class="post-media" src="${escapeHtml(post.media_url)}" controls playsinline preload="metadata"></video>`
      : `<img class="post-media" src="${escapeHtml(post.media_url)}" alt="Post shared by ${escapeHtml(name)}" loading="lazy" decoding="async">`)
    : '';

  const commentsHtml = state.comments.slice(-2).map(comment => `
    <div class="post-comment"><b>${escapeHtml(comment.profiles?.username || 'Member')}</b><span>${escapeHtml(comment.content)}</span></div>`).join('');

  card.innerHTML = `
    <header class="post-author">
      <a class="post-avatar-link" href="profile.html?id=${encodeURIComponent(post.user_id)}"><span class="post-avatar">${avatar}</span></a>
      <a class="post-author-meta post-author-profile" href="profile.html?id=${encodeURIComponent(post.user_id)}"><b>${escapeHtml(name)}</b><small>${formatRelativeTime(post.created_at)}</small></a>
      ${state.userId === post.user_id ? '<span class="post-you">Your post</span>' : ''}
      ${state.userId === post.user_id ? '<button type="button" class="post-more" data-action="delete" aria-label="Post options" title="Delete post">•••</button>' : ''}
    </header>
    ${post.content ? `<p class="post-content">${escapeHtml(post.content).replace(/\n/g, '<br>')}</p>` : ''}
    ${media}
    <div class="post-stats"><strong>${state.likes.toLocaleString('en-US')} likes</strong><span>${state.comments.length} comments</span></div>
    <div class="post-actions">
      <button type="button" class="post-action ${state.liked ? 'is-liked' : ''}" data-action="like" aria-pressed="${state.liked}"><span aria-hidden="true">${state.liked ? '♥' : '♡'}</span> <span>Like</span></button>
      <button type="button" class="post-action" data-action="focus-comment"><span aria-hidden="true">▢</span> Comment</button>
      <button type="button" class="post-action" data-action="share"><span aria-hidden="true">↗</span> Share</button>
    </div>
    <div class="post-comments-preview">${commentsHtml}</div>
    <form class="post-comment-form"><input type="text" maxlength="500" placeholder="Add a comment…" aria-label="Add a comment" ${state.userId ? '' : 'disabled'}><button type="submit" ${state.userId ? '' : 'disabled'}>Post</button></form>`;

  card.querySelector('[data-action="like"]').addEventListener('click', () => toggleLike(post.id, state));
  card.querySelector('[data-action="focus-comment"]').addEventListener('click', () => card.querySelector('.post-comment-form input')?.focus());
  card.querySelector('[data-action="share"]').addEventListener('click', async () => {
    const url = new URL(`index.html#post-${post.id}`, window.location.href).href;
    try {
      if (navigator.share) await navigator.share({ title: `MKRZ · ${name}`, url });
      else if (navigator.clipboard?.writeText) { await navigator.clipboard.writeText(url); showToast('Link copied', 'Post link copied to clipboard.', 'success'); }
      else showToast('Share post', url, 'info');
    } catch (error) { if (error.name !== 'AbortError') showToast('Share failed', error.message, 'error'); }
  });
  card.querySelector('[data-action="delete"]')?.addEventListener('click', () => deletePost(post.id));
  card.querySelector('.post-comment-form').addEventListener('submit', async event => {
    event.preventDefault();
    const input = event.currentTarget.querySelector('input');
    const content = input.value.trim();
    if (!content || !state.userId) return;
    const button = event.currentTarget.querySelector('button');
    button.disabled = true;
    const { error } = await client.from('post_comments').insert({ post_id: post.id, user_id: state.userId, content });
    button.disabled = false;
    if (error) return showToast('Comment failed', error.message, 'error');
    input.value = '';
    await refreshFeed(document.getElementById('mkrzPosts'));
  });
  return card;
}

async function publishPost(root) {
  const session = (await client.auth.getSession()).data.session;
  if (!session) return showToast('Sign in required', 'Please sign in to publish a post.', 'warning');
  const textarea = root.querySelector('#postContent');
  const fileInput = root.querySelector('#postMedia');
  const button = root.querySelector('#publishPost');
  const content = textarea.value.trim();
  const file = fileInput.files[0];
  if (!content && !file) return showToast('Empty post', 'Write something or attach a photo/video.', 'warning');
  if (file && file.size > 25 * 1024 * 1024) return showToast('File too large', 'Choose a file smaller than 25 MB.', 'warning');
  const allowedImages = ['image/jpeg','image/png','image/webp','image/gif','image/avif'];
  const allowedVideos = ['video/mp4','video/webm','video/quicktime'];
  if (file && !allowedImages.includes(file.type) && !allowedVideos.includes(file.type)) return showToast('Unsupported file', 'Choose JPG, PNG, WebP, GIF, AVIF, MP4, WebM or MOV.', 'warning');

  button.disabled = true; button.textContent = 'Sharing…';
  let uploadedPath = null; let postSaved = false;
  try {
    let mediaUrl = null, mediaType = null;
    if (file) {
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'bin';
      uploadedPath = `posts/${session.user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await client.storage.from('media').upload(uploadedPath, file, { cacheControl: '3600', upsert: false, contentType: file.type });
      if (uploadError) throw uploadError;
      mediaUrl = client.storage.from('media').getPublicUrl(uploadedPath).data.publicUrl;
      mediaType = file.type.startsWith('video/') ? 'video' : 'image';
    }
    const { error } = await client.from('posts').insert({ user_id: session.user.id, content, media_url: mediaUrl, media_type: mediaType });
    if (error) throw error;
    postSaved = true;
    textarea.value = ''; fileInput.value = '';
    root.querySelector('#postFileName').textContent = 'No media selected';
    const preview = root.querySelector('#postPreview'); if (preview) { preview.replaceChildren(); preview.hidden = true; }
    showToast('Published', 'Your post is now on the MKRZ feed.', 'success');
    await refreshFeed(root);
  } catch (error) {
    console.error('Publish post error:', error);
    if (uploadedPath && !postSaved) {
      const { error: cleanupError } = await client.storage.from('media').remove([uploadedPath]);
      if (cleanupError) console.warn('Could not clean up failed post upload:', cleanupError);
    }
    showToast('Publish failed', error.message || 'Please try again.', 'error');
  } finally {
    button.disabled = false; button.textContent = 'Share post';
  }
}

async function toggleLike(postId, state) {
  if (!state.userId) return showToast('Sign in required', 'Please sign in to like posts.', 'warning');
  const button = document.querySelector(`[data-post-id="${CSS.escape(postId)}"] [data-action="like"]`);
  if (button) button.disabled = true;
  const result = state.liked
    ? await client.from('post_likes').delete().eq('post_id', postId).eq('user_id', state.userId)
    : await client.from('post_likes').insert({ post_id: postId, user_id: state.userId });
  if (result.error) showToast('Like failed', result.error.message, 'error');
  else {
    const root = document.getElementById('mkrzPosts');
    if (root) await refreshFeed(root);
  }
  if (button?.isConnected) button.disabled = false;
}

function getMediaObjectPath(publicUrl) {
  if (!publicUrl) return null;
  try {
    const parsed = new URL(publicUrl);
    const marker = '/storage/v1/object/public/media/';
    const index = parsed.pathname.indexOf(marker);
    return index < 0 ? null : decodeURIComponent(parsed.pathname.slice(index + marker.length));
  } catch { return null; }
}

async function deletePost(postId) {
  if (!window.confirm('Delete this post? This cannot be undone.')) return;
  const { data: post, error: readError } = await client.from('posts').select('media_url').eq('id', postId).maybeSingle();
  if (readError) return showToast('Delete failed', readError.message, 'error');
  const { error } = await client.from('posts').delete().eq('id', postId);
  if (error) return showToast('Delete failed', error.message, 'error');
  const path = getMediaObjectPath(post?.media_url);
  if (path) {
    const { error: mediaError } = await client.storage.from('media').remove([path]);
    if (mediaError) showToast('Post deleted', 'The post was removed, but its media file could not be cleaned up.', 'warning');
    else showToast('Deleted', 'Your post and media were deleted.', 'success');
  } else showToast('Deleted', 'Your post was deleted.', 'success');
  const root = document.getElementById('mkrzPosts');
  if (root) await refreshFeed(root);
}

export default { initPosts };
