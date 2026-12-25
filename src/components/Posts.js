/**
 * MKRZ Social Feed
 * Additive post feed: text, optional media, likes and comments.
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
      if (lastPostsUserId === undefined) {
        lastPostsUserId = nextUserId;
        return;
      }
      if (nextUserId !== lastPostsUserId) {
        lastPostsUserId = nextUserId;
        const currentRoot = document.getElementById('mkrzPosts');
        if (currentRoot) refreshFeed(currentRoot);
      }
    });
  }
  const { data: { session } } = await client.auth.getSession();
  lastPostsUserId = session?.user?.id || null;
  const root = document.getElementById('mkrzPosts');
  if (!root) return;
  renderShell(root);
  await refreshFeed(root);
  if (feedChannel) client.removeChannel(feedChannel);
  feedChannel = client.channel('mkrz-social-feed')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'posts' }, () => refreshFeed(root))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'post_likes' }, () => refreshFeed(root))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'post_comments' }, () => refreshFeed(root))
    .subscribe();
}

function renderShell(root) {
  root.innerHTML = `
    <div class="posts-heading">
      <div><span class="posts-eyebrow">MKRZ COMMUNITY</span><h2 class="section-title">Community feed</h2><p class="section-subtitle">Share what's happening with your crew.</p></div>
    </div>
    <form class="post-composer" id="postComposer">
      <label class="post-composer-label" for="postContent">Create a post</label>
      <textarea id="postContent" maxlength="3000" placeholder="What's on your mind?" rows="3"></textarea>
      <div class="post-composer-actions">
        <label class="post-attach">＋ Photo or video<input id="postMedia" type="file" accept="image/*,video/mp4,video/webm,video/quicktime"></label>
        <span class="post-file-name" id="postFileName">No file selected</span>
        <button class="btn btn-primary" id="publishPost" type="submit">Publish</button>
      </div>
      <p class="post-auth-hint" id="postAuthHint"></p>
    </form>
    <div class="posts-list" id="postsList"><div class="posts-loading">Loading community posts…</div></div>`;
  const form = root.querySelector('#postComposer');
  const file = root.querySelector('#postMedia');
  const fileName = root.querySelector('#postFileName');
  file.addEventListener('change', () => { fileName.textContent = file.files[0]?.name || 'No file selected'; });
  form.addEventListener('submit', async (event) => {
    event.preventDefault();
    await publishPost(root);
  });
}

async function refreshFeed(root) {
  if (!root?.isConnected) return;
  if (loading) { refreshQueued = true; return; }
  loading = true;
  const list = root.querySelector('#postsList');
  try {
    const [{ data: posts, error }, { data: sessionData }] = await Promise.all([
      client.from('posts').select('id,user_id,content,media_url,media_type,created_at,profiles(username,avatar_url,level)').order('created_at', { ascending: false }).limit(40),
      client.auth.getSession()
    ]);
    if (error) throw error;
    const ids = (posts || []).map(post => post.id);
    let likes = [], comments = [];
    if (ids.length) {
      const [likesRes, commentsRes] = await Promise.all([
        client.from('post_likes').select('post_id,user_id').in('post_id', ids),
        client.from('post_comments').select('id,post_id,user_id,content,created_at,profiles(username)').in('post_id', ids).order('created_at', { ascending: true })
      ]);
      if (likesRes.error) throw likesRes.error;
      if (commentsRes.error) throw commentsRes.error;
      likes = likesRes.data || [];
      comments = commentsRes.data || [];
    }
    const userId = sessionData.session?.user?.id;
    const liked = new Set(likes.filter(item => item.user_id === userId).map(item => item.post_id));
    const likeCounts = likes.reduce((map, item) => { map[item.post_id] = (map[item.post_id] || 0) + 1; return map; }, {});
    const commentMap = comments.reduce((map, item) => { (map[item.post_id] ||= []).push(item); return map; }, {});
    const form = root.querySelector('#postComposer');
    const hint = root.querySelector('#postAuthHint');
    const textarea = root.querySelector('#postContent');
    const publish = root.querySelector('#publishPost');
    if (!userId) {
      hint.textContent = 'Sign in to publish, like or comment.';
      textarea.disabled = true;
      publish.disabled = true;
      root.querySelector('#postMedia').disabled = true;
    } else {
      hint.textContent = 'Be respectful and keep your posts friendly.';
      textarea.disabled = false;
      publish.disabled = false;
      root.querySelector('#postMedia').disabled = false;
    }
    list.innerHTML = '';
    if (!posts?.length) {
      list.innerHTML = '<div class="posts-empty">No posts yet. Be the first to share something with the crew!</div>';
    } else {
      posts.forEach(post => list.appendChild(renderPost(post, {
        liked: liked.has(post.id), likes: likeCounts[post.id] || 0,
        comments: commentMap[post.id] || [], userId
      })));
      const targetId = decodeURIComponent(window.location.hash.slice(1));
      if (targetId.startsWith('post-')) requestAnimationFrame(() => document.getElementById(targetId)?.scrollIntoView({ behavior: 'smooth', block: 'center' }));
    }
  } catch (error) {
    console.error('MKRZ feed error:', error);
    list.innerHTML = '<div class="posts-empty posts-error"><strong>We couldn’t load the feed.</strong><p>Check your connection, then try again.</p><button type="button" class="btn btn-primary" id="retryPosts">Try again</button></div>';
    root.querySelector('#retryPosts')?.addEventListener('click', () => {
      const retry = root.querySelector('#retryPosts');
      if (retry) { retry.disabled = true; retry.textContent = 'Loading…'; }
      refreshFeed(root);
    });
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
      ? `<video class="post-media" src="${escapeHtml(post.media_url)}" controls preload="metadata"></video>`
      : `<img class="post-media" src="${escapeHtml(post.media_url)}" alt="Post attachment" loading="lazy">`)
    : '';
  const commentsHtml = state.comments.slice(-3).map(comment => `
    <div class="post-comment"><b>${escapeHtml(comment.profiles?.username || 'Member')}</b><span>${escapeHtml(comment.content)}</span></div>`).join('');
  card.innerHTML = `
    <div class="post-author"><span class="post-avatar">${avatar}</span><a class="post-author-meta post-author-profile" href="profile.html?id=${encodeURIComponent(post.user_id)}"><b>${escapeHtml(name)}</b><small>${formatRelativeTime(post.created_at)}</small></a>
      ${state.userId === post.user_id ? '<span class="post-you">Your post</span>' : ''}
    </div>
    ${post.content ? `<p class="post-content">${escapeHtml(post.content).replace(/\n/g, '<br>')}</p>` : ''}
    ${media}
    <div class="post-stats"><span>${state.likes} likes</span><span>${state.comments.length} comments</span></div>
    <div class="post-actions">
      <button type="button" class="post-action ${state.liked ? 'is-liked' : ''}" data-action="like">${state.liked ? '♥ Liked' : '♡ Like'}</button>
      <button type="button" class="post-action" data-action="focus-comment">Comment</button>
      ${state.userId === post.user_id ? '<button type="button" class="post-action post-delete" data-action="delete">Delete</button>' : ''}
    </div>
    <div class="post-comments-preview">${commentsHtml}</div>
    <form class="post-comment-form"><input type="text" maxlength="500" placeholder="Write a comment…" aria-label="Write a comment" ${state.userId ? '' : 'disabled'}><button type="submit" ${state.userId ? '' : 'disabled'}>Send</button></form>`;
  card.querySelector('[data-action="like"]').addEventListener('click', () => toggleLike(post.id, state));
  card.querySelector('[data-action="focus-comment"]').addEventListener('click', () => card.querySelector('input')?.focus());
  card.querySelector('[data-action="delete"]')?.addEventListener('click', () => deletePost(post.id));
  card.querySelector('.post-comment-form').addEventListener('submit', async event => {
    event.preventDefault();
    const input = event.currentTarget.querySelector('input');
    const content = input.value.trim();
    if (!content || !state.userId) return;
    const { error } = await client.from('post_comments').insert({ post_id: post.id, user_id: state.userId, content });
    if (error) return showToast('Comment failed', error.message, 'error');
    input.value = '';
    await refreshFeed(card.closest('#mkrzPosts'));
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
  if (file && !(file.type.startsWith('image/') && file.type !== 'image/svg+xml') && !['video/mp4', 'video/webm', 'video/quicktime'].includes(file.type)) return showToast('Unsupported file', 'Choose a common image, MP4, WebM or MOV video.', 'warning');
  button.disabled = true;
  button.textContent = 'Publishing…';
  let uploadedPath = null;
  let postSaved = false;
  try {
    let mediaUrl = null, mediaType = null;
    if (file) {
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 10) || 'bin';
      uploadedPath = `posts/${session.user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await client.storage.from('media').upload(uploadedPath, file, { cacheControl: '3600', upsert: false });
      if (uploadError) throw uploadError;
      mediaUrl = client.storage.from('media').getPublicUrl(uploadedPath).data.publicUrl;
      mediaType = file.type.startsWith('video/') ? 'video' : 'image';
    }
    const { error } = await client.from('posts').insert({ user_id: session.user.id, content, media_url: mediaUrl, media_type: mediaType });
    if (error) throw error;
    postSaved = true;
    textarea.value = '';
    fileInput.value = '';
    root.querySelector('#postFileName').textContent = 'No file selected';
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
    button.disabled = false;
    button.textContent = 'Publish';
  }
}

async function toggleLike(postId, state) {
  if (!state.userId) return showToast('Sign in required', 'Please sign in to like posts.', 'warning');
  const result = state.liked
    ? await client.from('post_likes').delete().eq('post_id', postId).eq('user_id', state.userId)
    : await client.from('post_likes').insert({ post_id: postId, user_id: state.userId });
  if (result.error) return showToast('Like failed', result.error.message, 'error');
  const root = document.getElementById('mkrzPosts');
  if (root) await refreshFeed(root);
}

function getMediaObjectPath(publicUrl) {
  if (!publicUrl) return null;
  try {
    const parsed = new URL(publicUrl);
    const marker = '/storage/v1/object/public/media/';
    const index = parsed.pathname.indexOf(marker);
    return index < 0 ? null : decodeURIComponent(parsed.pathname.slice(index + marker.length));
  } catch {
    return null;
  }
}

async function deletePost(postId) {
  if (!window.confirm('Delete this post? This cannot be undone.')) return;
  const { data: post, error: readError } = await client.from('posts').select('media_url').eq('id', postId).maybeSingle();
  if (readError) return showToast('Delete failed', readError.message, 'error');
  const { error } = await client.from('posts').delete().eq('id', postId);
  if (error) return showToast('Delete failed', error.message, 'error');
  const mediaPath = getMediaObjectPath(post?.media_url);
  if (mediaPath) {
    const { error: mediaError } = await client.storage.from('media').remove([mediaPath]);
    if (mediaError) showToast('Post deleted', 'The post was removed, but its media file could not be cleaned up.', 'warning');
    else showToast('Deleted', 'Your post and its media were deleted.', 'success');
  } else {
    showToast('Deleted', 'Your post was deleted.', 'success');
  }
  const root = document.getElementById('mkrzPosts');
  if (root) await refreshFeed(root);
}

export default { initPosts };
