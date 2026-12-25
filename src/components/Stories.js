import { getSupabaseClient } from '../services/supabase.js';
import { escapeHtml, showToast } from '../utils/helpers.js';
import { onAuthChange } from '../services/auth.js';

const client = getSupabaseClient();
let channel = null;
let authListenerRegistered = false;
let lastStoryUserId;
let storyGroups = [];
let activeGroup = 0;
let activeStory = 0;
let storyTimer = null;

export async function initStories() {
  const root = document.getElementById('mkrzStories');
  if (!root) return;
  const { data: { session } } = await client.auth.getSession();
  lastStoryUserId = session?.user?.id || null;
  if (channel) { await client.removeChannel(channel); channel = null; }

  root.innerHTML = `
    <section class="mkrz-stories">
      <form id="storyForm" class="mkrz-story-form">
        <label class="story-upload-trigger" for="storyFile"><span class="story-add-icon">＋</span><span><b>Add to story</b><small>Share a photo or video</small></span><input id="storyFile" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif,video/mp4,video/webm" ${session ? '' : 'disabled'}></label>
        <input id="storyCaption" maxlength="240" placeholder="Add a caption…" aria-label="Story caption" ${session ? '' : 'disabled'}>
        <button type="submit" ${session ? '' : 'disabled'}>Share story</button>
      </form>
      <div id="storyList" class="mkrz-story-list" aria-label="Active stories"><div class="stories-loading">Loading stories…</div></div>
    </section>`;

  const form = root.querySelector('#storyForm');
  const fileInput = root.querySelector('#storyFile');
  fileInput.addEventListener('change', () => {
    const file = fileInput.files?.[0];
    const label = root.querySelector('.story-upload-trigger b');
    if (label) label.textContent = file?.name || 'Add to story';
  });
  form.addEventListener('submit', async event => {
    event.preventDefault();
    if (!session) return showToast('Sign in required', 'Sign in to share a story.', 'warning');
    const file = fileInput.files?.[0];
    const caption = root.querySelector('#storyCaption').value.trim();
    if (!file) return showToast('Choose media', 'Select a photo or video first.', 'warning');
    if (file.size > 20 * 1024 * 1024) return showToast('File too large', 'Stories must be smaller than 20 MB.', 'warning');
    const images = ['image/jpeg','image/png','image/webp','image/gif','image/avif'];
    if (!images.includes(file.type) && !['video/mp4','video/webm'].includes(file.type)) return showToast('Unsupported file', 'Choose a supported image, MP4 or WebM video.', 'warning');
    const button = form.querySelector('button[type="submit"]');
    button.disabled = true; button.textContent = 'Uploading…';
    let path = null; let saved = false;
    try {
      const ext = (file.name.split('.').pop() || 'bin').toLowerCase().replace(/[^a-z0-9]/g, '') || 'bin';
      path = `stories/${session.user.id}/${crypto.randomUUID()}.${ext}`;
      const { error: uploadError } = await client.storage.from('media').upload(path, file, { upsert: false, cacheControl: '3600', contentType: file.type });
      if (uploadError) throw uploadError;
      const mediaUrl = client.storage.from('media').getPublicUrl(path).data.publicUrl;
      const { error } = await client.from('stories').insert({
        user_id: session.user.id, media_url: mediaUrl,
        media_type: file.type.startsWith('video/') ? 'video' : 'image',
        caption, expires_at: new Date(Date.now() + 86400000).toISOString()
      });
      if (error) throw error;
      saved = true; form.reset();
      const label = root.querySelector('.story-upload-trigger b'); if (label) label.textContent = 'Add to story';
      showToast('Story shared', 'Your story is available for 24 hours.', 'success');
      await loadStories(root, session.user.id);
    } catch (error) {
      if (path && !saved) await client.storage.from('media').remove([path]);
      showToast('Upload failed', error.message || 'Could not publish your story.', 'error');
    } finally { button.disabled = false; button.textContent = 'Share story'; }
  });

  await loadStories(root, session?.user?.id);
  channel = client.channel('mkrz-stories-live')
    .on('postgres_changes', { event: '*', schema: 'public', table: 'stories' }, () => loadStories(root, session?.user?.id))
    .subscribe();
}

if (!authListenerRegistered) {
  authListenerRegistered = true;
  onAuthChange(({ session, ready }) => {
    if (!ready) return;
    const nextUserId = session?.user?.id || null;
    if (nextUserId !== lastStoryUserId) { lastStoryUserId = nextUserId; initStories(); }
  });
}

async function loadStories(root, userId) {
  const list = root.querySelector('#storyList');
  if (!list) return;
  const { data, error } = await client.from('stories')
    .select('id,user_id,media_url,media_type,caption,created_at,expires_at')
    .gt('expires_at', new Date().toISOString())
    .order('created_at', { ascending: true }).limit(100);
  if (error) { list.innerHTML = '<div class="stories-error">Stories are temporarily unavailable.</div>'; console.error('MKRZ stories:', error); return; }

  const ids = [...new Set((data || []).map(item => item.user_id))];
  const profileResult = ids.length
    ? await client.from('profiles').select('id,username,avatar_url').in('id', ids)
    : { data: [], error: null };
  const profiles = new Map((profileResult.data || []).map(profile => [profile.id, profile]));
  storyGroups = [];
  const grouped = new Map();
  (data || []).forEach(story => {
    if (!grouped.has(story.user_id)) grouped.set(story.user_id, []);
    grouped.get(story.user_id).push(story);
  });
  for (const [ownerId, stories] of grouped) {
    const profile = profiles.get(ownerId) || {};
    storyGroups.push({ ownerId, name: profile.username || 'MKRZ member', avatar: profile.avatar_url || '', stories });
  }
  // Put the signed-in user's story first so it is easy to add/view.
  storyGroups.sort((a, b) => a.ownerId === userId ? -1 : b.ownerId === userId ? 1 : new Date(b.stories.at(-1).created_at) - new Date(a.stories.at(-1).created_at));
  list.replaceChildren();
  if (!storyGroups.length) {
    const empty = document.createElement('div'); empty.className = 'stories-empty'; empty.textContent = 'No stories yet. Be the first to share a moment.'; list.append(empty); return;
  }
  storyGroups.forEach((group, index) => {
    const card = document.createElement('button');
    card.type = 'button'; card.className = 'mkrz-story-card';
    const latest = group.stories[group.stories.length - 1];
    const avatar = group.avatar
      ? '<img src="' + escapeHtml(group.avatar) + '" alt="">'
      : '<span class="story-initial">' + escapeHtml(group.name.slice(0, 1).toUpperCase()) + '</span>';
    card.innerHTML = `<span class="mkrz-story-media">${avatar}<span class="story-ring-count">${group.stories.length > 1 ? group.stories.length : ''}</span></span><b>${escapeHtml(group.ownerId === userId ? 'Your story' : group.name)}</b>`;
    card.addEventListener('click', () => openStoryViewer(index, 0, userId));
    list.append(card);
  });
}

function clearStoryTimer() {
  if (storyTimer) { clearTimeout(storyTimer); storyTimer = null; }
}
function closeStoryViewer() {
  clearStoryTimer();
  const viewer = document.querySelector('.mkrz-story-viewer');
  viewer?.querySelector('video')?.pause();
  viewer?.remove();
  document.removeEventListener('keydown', storyKeyHandler);
}
function storyKeyHandler(event) {
  if (event.key === 'Escape') closeStoryViewer();
  if (event.key === 'ArrowRight') advanceStory(1);
  if (event.key === 'ArrowLeft') advanceStory(-1);
}
function openStoryViewer(groupIndex, storyIndex, userId) {
  const group = storyGroups[groupIndex];
  if (!group) return;
  activeGroup = groupIndex; activeStory = storyIndex;
  closeStoryViewer();
  const viewer = document.createElement('div');
  viewer.className = 'mkrz-story-viewer'; viewer.dataset.userId = userId || ''; viewer.setAttribute('role', 'dialog'); viewer.setAttribute('aria-modal', 'true');
  viewer.innerHTML = `<div class="story-viewer-card"><div class="story-progress" id="storyProgress"></div><header class="story-viewer-head"><strong id="storyOwner"></strong><button type="button" class="mkrz-story-close" aria-label="Close story">×</button></header><div class="mkrz-story-stage" id="storyStage"></div><p class="story-viewer-caption" id="storyCaption"></p><button class="story-nav story-prev" type="button" aria-label="Previous story">‹</button><button class="story-nav story-next" type="button" aria-label="Next story">›</button></div>`;
  document.body.append(viewer);
  viewer.querySelector('.mkrz-story-close').addEventListener('click', closeStoryViewer);
  viewer.addEventListener('click', event => { if (event.target === viewer) closeStoryViewer(); });
  viewer.querySelector('.story-prev').addEventListener('click', () => advanceStory(-1));
  viewer.querySelector('.story-next').addEventListener('click', () => advanceStory(1));
  document.addEventListener('keydown', storyKeyHandler);
  showStory(userId);
}
async function showStory(userId) {
  clearStoryTimer();
  const group = storyGroups[activeGroup];
  const story = group?.stories[activeStory];
  const viewer = document.querySelector('.mkrz-story-viewer');
  const stage = viewer?.querySelector('#storyStage');
  if (!story || !viewer || !stage) return closeStoryViewer();
  viewer.querySelector('#storyOwner').textContent = group.name;
  viewer.querySelector('#storyCaption').textContent = story.caption || '';
  const progress = viewer.querySelector('#storyProgress');
  progress.innerHTML = group.stories.map((_, i) => `<span class="${i < activeStory ? 'done' : i === activeStory ? 'current' : ''}"><i></i></span>`).join('');
  stage.replaceChildren();
  const media = document.createElement(story.media_type === 'video' ? 'video' : 'img');
  media.src = story.media_url; media.alt = 'Story shared by ' + group.name;
  if (media.tagName === 'VIDEO') { media.controls = true; media.autoplay = true; media.playsInline = true; }
  stage.append(media);
  if (userId && story.user_id !== userId) {
    const { error } = await client.from('story_views').insert({ story_id: story.id, viewer_id: userId });
    if (error && !String(error.code || '').startsWith('23')) console.debug('Story view record:', error.message);
  }
  const duration = story.media_type === 'video' ? 15000 : 5500;
  const currentProgress = progress.querySelector('.current i');
  requestAnimationFrame(() => { if (currentProgress) { currentProgress.style.transitionDuration = duration + 'ms'; currentProgress.style.width = '100%'; } });
  storyTimer = setTimeout(() => advanceStory(1), duration);
}
function advanceStory(direction) {
  const group = storyGroups[activeGroup];
  if (!group) return closeStoryViewer();
  const next = activeStory + direction;
  const viewer = document.querySelector('.mkrz-story-viewer');
  const viewerUserId = viewer?.dataset.userId || null;
  if (next >= 0 && next < group.stories.length) { activeStory = next; showStory(viewerUserId); return; }
  const nextGroup = activeGroup + (direction > 0 ? 1 : -1);
  if (nextGroup < 0 || nextGroup >= storyGroups.length) return closeStoryViewer();
  activeGroup = nextGroup;
  activeStory = direction > 0 ? 0 : storyGroups[nextGroup].stories.length - 1;
  showStory(viewerUserId);
}
export default { initStories };
