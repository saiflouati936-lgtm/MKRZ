/**
 * Authentication Service
 * Handles Supabase auth, user profiles, sessions
 */

import { getSupabaseClient } from './supabase.js';
import { createLevelBadge, getAvatarRingClass } from './levels.js';
import { escapeHtml, showToast } from '../utils/helpers.js';

const client = getSupabaseClient();

const listeners = [];
const state = {
  session: null,
  profile: null,
  ready: false
};

function notify() {
  listeners.forEach(fn => fn(state));
}

function updateAdminClass() {
  if (typeof document !== 'undefined') {
    document.body.classList.toggle('is-admin', isAdmin());
  }
}

/**
 * Load user profile from database
 */
async function loadProfile(userId) {
  if (!userId) return null;
  const { data, error } = await client
    .from('profiles')
    .select('*')
    .eq('id', userId)
    .single();
  if (error) {
    console.error('Failed to load profile:', error);
    return null;
  }
  return data || null;
}

/**
 * Refresh auth state
 */
async function refresh(session) {
  state.session = session || null;
  state.profile = session ? await loadProfile(session.user.id) : null;
  state.ready = true;
  updateAdminClass();
  renderAuthSlot();
  notify();
  if (session) showVoiceWelcome(session.user.id);
}

/**
 * Show one optional Tunisian-Arabic voice greeting per signed-in tab session.
 * Speech starts only after the visitor presses the play button (browser policy).
 */
function showVoiceWelcome(userId) {
  if (typeof window === 'undefined' || !document.body) return;

  const key = `mkrz-voice-welcome-v2-${userId}`;
  try {
    if (sessionStorage.getItem(key)) return;
    sessionStorage.setItem(key, 'shown');
  } catch (_) {
    // Continue without session storage.
  }

  const name = state.profile?.username || state.session?.user?.email?.split('@')[0] || 'صاحبنا';
  const panel = document.createElement('aside');
  panel.setAttribute('dir', 'rtl');
  panel.setAttribute('role', 'status');
  panel.setAttribute('aria-label', 'ترحيب صوتي');
  panel.style.cssText = 'position:fixed;z-index:9999;bottom:18px;right:18px;max-width:min(360px,calc(100vw - 36px));padding:16px;background:linear-gradient(145deg,#192326,#111719);color:#f2f5f3;border:1px solid rgba(233,173,117,.42);border-radius:16px;box-shadow:0 16px 44px #0008;font-family:inherit;';

  const title = document.createElement('div');
  title.textContent = `🎉 أهلا بيك يا ${name}!`;
  title.style.cssText = 'font-weight:800;margin-bottom:6px;font-size:16px;';
  const message = document.createElement('div');
  message.textContent = 'عندنا ترحيب صوتي تونسي مخصوص ليك 😄';
  message.style.cssText = 'font-size:13px;opacity:.88;margin-bottom:12px;';
  const actions = document.createElement('div');
  actions.style.cssText = 'display:flex;gap:8px;flex-wrap:wrap;';
  const play = document.createElement('button');
  play.type = 'button';
  play.textContent = '🔊 اسمع الترحيب';
  play.style.cssText = 'border:0;border-radius:9px;padding:9px 12px;background:#7564ff;color:white;font-weight:700;cursor:pointer;';
  const close = document.createElement('button');
  close.type = 'button';
  close.textContent = 'موش توا';
  close.style.cssText = 'border:1px solid #777;border-radius:9px;padding:9px 12px;background:transparent;color:white;cursor:pointer;';

  // Play the audio track from the uploaded MP4; the video itself stays hidden.
  const media = document.createElement('video');
  media.preload = 'none';
  media.playsInline = true;
  media.controls = false;
  media.src = 'https://iqhmgefdshmeozcdtrah.supabase.co/storage/v1/object/public/media/1adbeee1-150b-4c95-b79a-d491a11520c3/1797957711199-lv_0_20261222173128.mp4';
  media.style.cssText = 'position:absolute;width:1px;height:1px;opacity:0;pointer-events:none;';
  panel.appendChild(media);

  play.addEventListener('click', async () => {
    try {
      if (!media.paused) {
        media.pause();
        media.currentTime = 0;
      }
      await media.play();
      play.textContent = '🔊 يعاود الترحيب';
      message.textContent = 'الترحيب يخدم… 😄';
    } catch (error) {
      console.error('Welcome audio playback failed:', error);
      message.textContent = 'ما نجّمش نشغّل الصوت. تثبّت من رابط الملف وإمكانية الوصول إليه.';
      play.textContent = '🔁 حاول مرة أخرى';
    }
  });

  media.addEventListener('ended', () => {
    play.textContent = '🔊 اسمع الترحيب مرة أخرى';
    message.textContent = 'مرحبا بيك في MKRZ! 😄';
  });

  close.addEventListener('click', () => {
    media.pause();
    media.removeAttribute('src');
    media.load();
    panel.remove();
  });

  actions.append(play, close);
  panel.append(title, message, actions);
  document.body.appendChild(panel);
}

/**
 * Initialize auth - call on app start
 */
export function initAuth() {
  client.auth.getSession().then(({ data }) => refresh(data.session));
  client.auth.onAuthStateChange((_event, session) => refresh(session));
  
  // Listen for DOM ready to render auth slot
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', renderAuthSlot);
    } else {
      renderAuthSlot();
    }
  }
}

/**
 * Subscribe to auth changes
 */
export function onAuthChange(fn) {
  listeners.push(fn);
  if (state.ready) fn(state);
}

/**
 * Check if current user is admin (level 8)
 */
export function isAdmin() {
  return !!(state.profile && state.profile.level === 8);
}

/**
 * Get current auth state
 */
export function getAuthState() {
  return { ...state };
}

/**
 * Sign out current user
 */
export function signOut() {
  return client.auth.signOut();
}

/**
 * Open login modal
 */
export function openLogin() {
  if (typeof window !== 'undefined' && window.MKRZAuth) {
    window.MKRZAuth.openLogin();
  }
}

/**
 * Upload avatar image
 */
export async function uploadAvatar(file) {
  if (!file || !state.session) return;
  const allowedAvatarTypes = ['image/jpeg', 'image/png', 'image/webp', 'image/gif', 'image/avif'];
  if (!allowedAvatarTypes.includes(file.type)) {
    throw new Error('Choose a JPG, PNG, WebP, GIF or AVIF image.');
  }
  if (file.size > 5 * 1024 * 1024) {
    throw new Error('Avatar images must be 5 MB or smaller.');
  }

  const ext = file.name.includes('.') ? file.name.split('.').pop().toLowerCase().replace(/[^a-z0-9]/g, '') : 'jpg';
  const path = `${state.session.user.id}/avatar.${ext}`;

  const { error: upErr } = await client.storage
    .from('avatars')
    .upload(path, file, { upsert: true, cacheControl: '3600' });
  
  if (upErr) throw new Error('Avatar upload failed: ' + upErr.message);

  const { data: pub } = client.storage.from('avatars').getPublicUrl(path);
  const freshUrl = pub.publicUrl + '?t=' + Date.now();

  await client.from('profiles').update({ avatar_url: freshUrl }).eq('id', state.session.user.id);
  
  state.profile = await loadProfile(state.session.user.id);
  renderAuthSlot();
  notify();
  
  return freshUrl;
}

/**
 * Render auth slot in navbar
 */
function renderAuthSlot() {
  const slot = document.getElementById('authSlot');
  if (!slot) return;

  if (!state.session) {
    slot.innerHTML = `<button class="btn btn-primary" id="openAuthBtn">Sign in</button>`;
    const btn = document.getElementById('openAuthBtn');
    if (btn) btn.onclick = () => openAuthModal();
    return;
  }

  const name = state.profile?.username || state.session.user.email;
  const level = state.profile?.level || 1;
  const points = state.profile?.points || 0;
  const avatarUrl = state.profile?.avatar_url;
  const admin = isAdmin();

  const avatarHtml = avatarUrl
    ? `<img src="${escapeHtml(avatarUrl)}" alt="" class="user-avatar-img">`
    : name.charAt(0).toUpperCase();

  slot.innerHTML = `
    <div class="user-menu">
      <button class="user-chip" id="userChipBtn" aria-expanded="false" aria-haspopup="true">
        <span class="avatar avatar-sm ${getAvatarRingClass(level)} ${avatarUrl ? 'has-img' : ''}">${avatarHtml}</span>
        ${escapeHtml(name)} ${createLevelBadge(level, points)}
      </button>
      <div class="user-dropdown" id="userDropdown" role="menu">
        ${!admin ? `<div class="user-points">Your points: <span class="user-points-value">${points.toLocaleString('en-US')}</span></div>` : ''}
        <a href="profile.html" class="dropdown-item" role="menuitem">◎ My profile</a>
        <label class="dropdown-item" role="menuitem">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>
          Change your avatar
          <input type="file" accept="image/*" id="avatarInput" hidden>
        </label>
        ${admin ? '<a href="admin.html" class="dropdown-item" role="menuitem"><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><rect x="2" y="3" width="20" height="14" rx="2"/><path d="M8 21h8M12 17v4"/></svg>Dashboard</a>' : ''}
        <button class="dropdown-item danger" id="logoutBtn" role="menuitem">
          <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><path d="M9 21H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2h4"/><polyline points="16 17 21 12 16 7"/><line x1="21" y1="12" x2="9" y2="12"/></svg>
          Sign out
        </button>
      </div>
    </div>`;

  const chipBtn = document.getElementById('userChipBtn');
  const dropdown = document.getElementById('userDropdown');
  const logoutBtn = document.getElementById('logoutBtn');
  const avatarInput = document.getElementById('avatarInput');

  if (chipBtn && dropdown) {
    chipBtn.onclick = () => {
      const isOpen = dropdown.classList.toggle('open');
      chipBtn.setAttribute('aria-expanded', isOpen);
    };
  }

  if (logoutBtn) {
    logoutBtn.onclick = () => signOut();
  }

  if (avatarInput) {
    avatarInput.addEventListener('change', async (e) => {
      const file = e.target.files[0];
      if (file) {
        try {
          await uploadAvatar(file);
        } catch (err) {
          showToast('Error', err.message, 'error');
        }
      }
      avatarInput.value = '';
    });
  }

  // Close dropdown on outside click
  document.addEventListener('click', (e) => {
    const menu = document.querySelector('.user-menu');
    if (menu && !menu.contains(e.target) && dropdown?.classList.contains('open')) {
      dropdown.classList.remove('open');
      chipBtn?.setAttribute('aria-expanded', 'false');
    }
  });
}

/**
 * Auth Modal Management
 */
let authModal = null;

function buildAuthModal() {
  if (authModal) return authModal;

  authModal = document.createElement('div');
  authModal.className = 'auth-modal';
  authModal.id = 'authModal';
  authModal.innerHTML = `
    <div class="auth-modal-content" role="dialog" aria-modal="true" aria-labelledby="authModalTitle">
      <button class="auth-modal-close" aria-label="Close">&times;</button>
      <h2 id="authModalTitle" class="visually-hidden">Sign in</h2>
      <div class="auth-tabs" role="tablist">
        <button class="auth-tab active" role="tab" data-tab="login" aria-selected="true">Sign in</button>
        <button class="auth-tab" role="tab" data-tab="signup" aria-selected="false">Create account</button>
      </div>
      <form id="loginForm" class="auth-form" role="tabpanel" aria-labelledby="loginTab">
        <div class="form-field">
          <label class="form-label" for="loginEmail">Email address</label>
          <input type="email" id="loginEmail" class="form-input" placeholder="Email address" required autocomplete="email">
        </div>
        <div class="form-field">
          <label class="form-label" for="loginPass">Password</label>
          <input type="password" id="loginPass" class="form-input" placeholder="Password" required autocomplete="current-password">
        </div>
        <button type="submit" class="btn btn-primary btn-block btn-lg">Sign in</button>
        <p class="auth-message" id="loginMsg" aria-live="polite"></p>
      </form>
      <form id="signupForm" class="auth-form hidden" role="tabpanel" aria-labelledby="signupTab" hidden>
        <div class="form-field">
          <label class="form-label" for="signupName">Username</label>
          <input type="text" id="signupName" class="form-input" placeholder="Your name" required autocomplete="name" minlength="2" maxlength="30">
        </div>
        <div class="form-field">
          <label class="form-label" for="signupEmail">Email address</label>
          <input type="email" id="signupEmail" class="form-input" placeholder="Email address" required autocomplete="email">
        </div>
        <div class="form-field">
          <label class="form-label" for="signupPass">Password</label>
          <input type="password" id="signupPass" class="form-input" placeholder="Password (at least 6 characters)" required minlength="6" autocomplete="new-password">
        </div>
        <button type="submit" class="btn btn-primary btn-block btn-lg">Create account</button>
        <p class="auth-message" id="signupMsg" aria-live="polite"></p>
      </form>
    </div>`;

  document.body.appendChild(authModal);

  // Event listeners
  authModal.querySelector('.auth-modal-close').onclick = closeAuthModal;
  authModal.addEventListener('click', (e) => {
    if (e.target === authModal) closeAuthModal();
  });

  // Tab switching
  authModal.querySelectorAll('.auth-tab').forEach(tab => {
    tab.onclick = () => {
      const target = tab.dataset.tab;
      authModal.querySelectorAll('.auth-tab').forEach(t => {
        t.classList.remove('active');
        t.setAttribute('aria-selected', 'false');
      });
      tab.classList.add('active');
      tab.setAttribute('aria-selected', 'true');
      
      const loginForm = authModal.querySelector('#loginForm');
      const signupForm = authModal.querySelector('#signupForm');
      
      if (target === 'login') {
        loginForm.classList.remove('hidden');
        loginForm.removeAttribute('hidden');
        signupForm.classList.add('hidden');
        signupForm.setAttribute('hidden', '');
      } else {
        signupForm.classList.remove('hidden');
        signupForm.removeAttribute('hidden');
        loginForm.classList.add('hidden');
        loginForm.setAttribute('hidden', '');
      }
    };
  });

  // Login form
  authModal.querySelector('#loginForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = authModal.querySelector('#loginMsg');
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const email = authModal.querySelector('#loginEmail').value;
    const password = authModal.querySelector('#loginPass').value;

    msg.textContent = 'Signing in...';
    msg.className = 'auth-message';
    submitBtn.disabled = true;
    submitBtn.classList.add('btn-loading');

    const { error } = await client.auth.signInWithPassword({ email, password });
    
    submitBtn.disabled = false;
    submitBtn.classList.remove('btn-loading');

    if (error) {
      msg.textContent = 'Error: ' + error.message;
      msg.className = 'auth-message error';
      return;
    }
    closeAuthModal();
  });

  // Signup form
  authModal.querySelector('#signupForm').addEventListener('submit', async (e) => {
    e.preventDefault();
    const msg = authModal.querySelector('#signupMsg');
    const submitBtn = e.target.querySelector('button[type="submit"]');
    const username = authModal.querySelector('#signupName').value.trim();
    const email = authModal.querySelector('#signupEmail').value;
    const password = authModal.querySelector('#signupPass').value;

    if (username.length < 2) {
      msg.textContent = 'Username must be at least 2 characters';
      msg.className = 'auth-message error';
      return;
    }

    msg.textContent = 'Creating account...';
    msg.className = 'auth-message';
    submitBtn.disabled = true;
    submitBtn.classList.add('btn-loading');

    const { error } = await client.auth.signUp({
      email,
      password,
      options: { data: { username } }
    });

    submitBtn.disabled = false;
    submitBtn.classList.remove('btn-loading');

    if (error) {
      msg.textContent = 'Error: ' + error.message;
      msg.className = 'auth-message error';
      return;
    }
    
    msg.textContent = 'Done! If email confirmation is required, open the link in your inbox, then sign in.';
    msg.className = 'auth-message success';
  });

  return authModal;
}

export function openAuthModal() {
  const modal = buildAuthModal();
  requestAnimationFrame(() => modal.classList.add('open'));
  document.body.style.overflow = 'hidden';
  
  // Focus first input
  setTimeout(() => {
    const input = modal.querySelector('input:not([hidden])');
    input?.focus();
  }, 100);
}

export function closeAuthModal() {
  const modal = document.getElementById('authModal');
  if (modal) {
    modal.classList.remove('open');
    document.body.style.overflow = '';
  }
}

// Export for global access (legacy)
if (typeof window !== 'undefined') {
  window.MKRZAuth = {
    state,
    onChange: onAuthChange,
    isAdmin,
    signOut,
    openLogin: openAuthModal,
    getState: getAuthState
  };
}

export default {
  initAuth,
  onAuthChange,
  isAdmin,
  getState: getAuthState,
  signOut,
  openLogin: openAuthModal,
  uploadAvatar
};