import { getSupabaseClient } from '../services/supabase.js';
import { getAuthState, onAuthChange, uploadAvatar, openLogin } from '../services/auth.js';
import { initNavbar } from '../components/Navbar.js';
import { initChat } from '../components/Chat.js';
import { escapeHtml, showToast, formatRelativeTime } from '../utils/helpers.js';
import { createLevelBadge, getAvatarRingClass } from '../services/levels.js';

const client = getSupabaseClient();
let currentProfileId = null;

export async function initProfilePage() {
  initNavbar();
  initChat();
  const params = new URLSearchParams(window.location.search);
  const requestedId = params.get('id');
  const state = getAuthState();
  currentProfileId = requestedId || state.session?.user?.id || null;
  onAuthChange(({ ready, session }) => {
    if (!ready) return;
    if (!requestedId && session?.user?.id && !currentProfileId) {
      currentProfileId = session.user.id;
      loadProfilePage();
    }
    if (!session && !requestedId) renderSignedOut();
  });
  await loadProfilePage();
}

async function loadProfilePage() {
  const root = document.getElementById('profileRoot');
  if (!root) return;
  if (!currentProfileId) { renderSignedOut(); return; }
  root.innerHTML = '<div class="profile-loading">Loading profile…</div>';
  const [{ data: profile, error }, { data: posts, error: postsError }] = await Promise.all([
    client.from('profiles').select('id,username,bio,avatar_url,level,points,created_at').eq('id', currentProfileId).maybeSingle(),
    client.from('posts').select('id,content,media_url,media_type,created_at').eq('user_id', currentProfileId).order('created_at', { ascending: false }).limit(18)
  ]);
  if (error || !profile) {
    root.innerHTML = '<div class="profile-empty">This profile is unavailable.</div>';
    return;
  }
  const own = getAuthState().session?.user?.id === profile.id;
  const name = profile.username || 'MKRZ Member';
  const avatar = profile.avatar_url
    ? '<img src="' + escapeHtml(profile.avatar_url) + '" alt="' + escapeHtml(name) + '">'
    : '<span>' + escapeHtml(name.charAt(0).toUpperCase()) + '</span>';
  root.innerHTML = `
    <section class="profile-hero">
      <div class="profile-cover"></div>
      <div class="profile-identity">
        <div class="profile-avatar ${getAvatarRingClass(profile.level)}">${avatar}</div>
        <div class="profile-heading"><span class="profile-kicker">MKRZ MEMBER</span><h1>${escapeHtml(name)}</h1><div class="profile-rank">${createLevelBadge(profile.level, profile.points)}</div></div>
        ${own ? '<button class="profile-edit-trigger" id="editProfileBtn" type="button">Edit profile</button>' : '<a class="profile-back-link" href="friends.html">All members</a>'}
      </div>
      <p class="profile-bio">${escapeHtml(profile.bio || (own ? 'Add a short bio to introduce yourself.' : 'This member has not added a bio yet.'))}</p>
      <div class="profile-stats"><div><strong>${(posts || []).length}</strong><span>Recent posts</span></div><div><strong>${Number(profile.points || 0).toLocaleString('en-US')}</strong><span>Points</span></div><div><strong>${Number(profile.level || 1)}</strong><span>Level</span></div></div>
    </section>
    ${own ? '<section class="profile-editor" id="profileEditor" hidden><div class="profile-editor-head"><div><span class="profile-kicker">YOUR ACCOUNT</span><h2>Edit your profile</h2></div><button type="button" class="profile-close" id="closeProfileEditor" aria-label="Close">×</button></div><form id="profileForm"><label>Profile photo<input id="profileAvatar" type="file" accept="image/jpeg,image/png,image/webp,image/gif,image/avif"></label><label>Username<input id="profileUsername" type="text" minlength="2" maxlength="30" required value="' + escapeHtml(profile.username || '') + '"></label><label>Bio<textarea id="profileBio" maxlength="180" rows="3" placeholder="Tell the crew a little about yourself…">' + escapeHtml(profile.bio || '') + '</textarea></label><p class="profile-form-message" id="profileFormMessage" aria-live="polite"></p><button class="profile-save" type="submit">Save changes</button></form></section>' : ''}
    <section class="profile-posts"><div class="profile-posts-heading"><div><span class="profile-kicker">THEIR ACTIVITY</span><h2>Posts</h2></div></div><div class="profile-post-grid" id="profilePostGrid"></div></section>`;
  if (own) wireEditor(profile);
  renderPosts(postsError ? [] : (posts || []));
}

function wireEditor(profile) {
  const editor = document.getElementById('profileEditor');
  document.getElementById('editProfileBtn')?.addEventListener('click', () => { editor.hidden = false; editor.scrollIntoView({ behavior: 'smooth', block: 'center' }); });
  document.getElementById('closeProfileEditor')?.addEventListener('click', () => { editor.hidden = true; });
  document.getElementById('profileForm')?.addEventListener('submit', async event => {
    event.preventDefault();
    const form = event.currentTarget;
    const message = document.getElementById('profileFormMessage');
    const button = form.querySelector('button[type="submit"]');
    const username = document.getElementById('profileUsername').value.trim();
    const bio = document.getElementById('profileBio').value.trim();
    if (username.length < 2) { message.textContent = 'Username must contain at least 2 characters.'; return; }
    button.disabled = true;
    message.textContent = 'Saving…';
    try {
      const { data: duplicate, error: duplicateError } = await client.from('profiles').select('id').ilike('username', username).neq('id', profile.id).limit(1);
      if (duplicateError) throw duplicateError;
      if (duplicate?.length) throw new Error('That username is already in use.');
      const { error } = await client.from('profiles').update({ username, bio }).eq('id', profile.id);
      if (error) throw error;
      const avatarFile = document.getElementById('profileAvatar').files?.[0];
      if (avatarFile) await uploadAvatar(avatarFile);
      message.textContent = 'Profile updated successfully.';
      await loadProfilePage();
    } catch (error) {
      message.textContent = error.message || 'Could not update your profile.';
    } finally {
      button.disabled = false;
    }
  });
}

function renderPosts(posts) {
  const grid = document.getElementById('profilePostGrid');
  if (!grid) return;
  if (!posts.length) { grid.innerHTML = '<p class="profile-empty">No posts to show yet.</p>'; return; }
  grid.innerHTML = posts.map(post => {
    const media = post.media_url
      ? (post.media_type === 'video' ? '<video src="' + escapeHtml(post.media_url) + '" muted preload="metadata"></video>' : '<img src="' + escapeHtml(post.media_url) + '" alt="Post image" loading="lazy">')
      : '<div class="profile-text-post">' + escapeHtml(post.content || 'Post').slice(0, 180) + '</div>';
    return '<a class="profile-post-tile" href="index.html#post-' + encodeURIComponent(post.id) + '">' + media + '<span>' + escapeHtml(formatRelativeTime(post.created_at)) + '</span></a>';
  }).join('');
}

function renderSignedOut() {
  const root = document.getElementById('profileRoot');
  if (!root) return;
  root.innerHTML = '<div class="profile-empty"><h2>Sign in to view your profile</h2><button class="profile-save" id="profileSignIn" type="button">Sign in</button></div>';
  document.getElementById('profileSignIn')?.addEventListener('click', openLogin);
}

export default { initProfilePage };
