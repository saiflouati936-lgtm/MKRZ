/**
 * Home Page Component
 * Hero section, stats, leader, recent media preview
 */

import { createEl, on, $, $$ } from '../utils/dom.js';
import { escapeHtml, formatNumber, showToast, isImageFile } from '../utils/helpers.js';
import { getSupabaseClient } from '../services/supabase.js';
import { onAuthChange } from '../services/auth.js';
import { createLevelBadge, getAvatarRingClass } from '../services/levels.js';
import { initPosts } from './Posts.js';
import { initDirectMessages } from './DirectMessages.js';
import { initStories } from './Stories.js';
import { initNotifications } from './Notifications.js';

const client = getSupabaseClient();

export async function initHome() {
  // Particles
  initParticles();

  // Load stats
  await loadStats();

  // Load recent media
  await loadRecent();

  // Personal sidebar and discoverable community members
  initProfileMini();
  await loadSuggestedMembers();

  // Load leader and live social modules
  await loadLeader();
  await initPosts();
  await initDirectMessages();
  await initStories();
  await initNotifications();
}

function initProfileMini() {
  const slot = $('#igProfileMini');
  if (!slot) return;
  onAuthChange(({ ready, session, profile }) => {
    if (!ready) return;
    const name = profile?.username || session?.user?.email?.split('@')[0] || 'Welcome to MKRZ';
    const avatar = profile?.avatar_url
      ? '<img src="' + escapeHtml(profile.avatar_url) + '" alt="">'
      : '<span>' + escapeHtml(name.slice(0, 1).toUpperCase()) + '</span>';
    slot.innerHTML = `
      <a class="ig-profile-avatar" href="${session ? 'profile.html' : 'index.html'}" aria-label="Open your profile">${avatar}</a>
      <div class="ig-profile-copy"><strong>${escapeHtml(name)}</strong><span>${session ? 'Your MKRZ profile' : 'Your space, your people.'}</span></div>
      ${session ? '<a class="ig-profile-link" href="profile.html">View</a>' : '<button class="ig-profile-link" type="button" id="sidebarSignIn">Sign in</button>'}`;
    slot.querySelector('#sidebarSignIn')?.addEventListener('click', () => window.MKRZAuth?.openLogin?.());
  });
}

async function loadSuggestedMembers() {
  const root = $('#mkrzSuggestedMembers');
  if (!root) return;
  const { data: { session } } = await client.auth.getSession();
  let query = client.from('profiles').select('id,username,avatar_url,level,points').order('points', { ascending: false }).limit(5);
  if (session?.user?.id) query = query.neq('id', session.user.id);
  const { data, error } = await query;
  if (error) {
    console.warn('Suggested members unavailable:', error.message);
    root.innerHTML = '<p class="suggestion-empty">Community suggestions will appear here.</p>';
    return;
  }
  if (!data?.length) {
    root.innerHTML = '<p class="suggestion-empty">Invite your crew to join MKRZ.</p>';
    return;
  }
  root.innerHTML = data.map(member => {
    const name = member.username || 'MKRZ member';
    const avatar = member.avatar_url
      ? '<img src="' + escapeHtml(member.avatar_url) + '" alt="">'
      : '<span>' + escapeHtml(name.slice(0, 1).toUpperCase()) + '</span>';
    return `<a class="suggestion-member" href="profile.html?id=${encodeURIComponent(member.id)}">
      <span class="suggestion-avatar">${avatar}</span><span class="suggestion-copy"><b>${escapeHtml(name)}</b><small>${member.level === 8 ? 'Community leader' : 'MKRZ member'}</small></span><span class="suggestion-action">View</span>
    </a>`;
  }).join('');
}

function initParticles() {
  const field = $('#particleField');
  if (!field) return;

  const colors = ['#6f5cff', '#ff4d8d', '#ffd76a', '#4fc3f7'];
  
  for (let i = 0; i < 20; i++) {
    const s = createEl('span', { class: 'particle' });
    const size = 4 + Math.random() * 12;
    s.style.left = Math.random() * 100 + '%';
    s.style.width = size + 'px';
    s.style.height = size + 'px';
    s.style.setProperty('--particle-color', colors[i % colors.length]);
    s.style.setProperty('--particle-dur', (10 + Math.random() * 12).toFixed(1) + 's');
    s.style.setProperty('--particle-delay', (-(Math.random() * 20)).toFixed(1) + 's');
    s.style.setProperty('--particle-drift', Math.round(Math.random() * 80 - 40) + 'px');
    field.appendChild(s);
  }
}

async function loadStats() {
  try {
    const [membersRes, filesRes, msgRes] = await Promise.all([
      client.from('profiles').select('*', { count: 'exact', head: true }),
      countFilesRecursively(),
      client.from('messages').select('*', { count: 'exact', head: true })
    ]);

    animateCount($('#statFilesHome'), filesRes || 0);
    animateCount($('#statMembersHome'), membersRes.count || 0);
    animateCount($('#statMsgsHome'), msgRes.count || 0);
  } catch (err) {
    console.error('Stats error:', err);
  }
}

function animateCount(el, target, duration = 1200) {
  if (!el) return;
  const start = performance.now();
  
  function tick(now) {
    const p = Math.min(1, (now - start) / duration);
    const eased = 1 - Math.pow(1 - p, 3);
    el.textContent = formatNumber(Math.round(eased * target));
    if (p < 1) requestAnimationFrame(tick);
  }
  
  requestAnimationFrame(tick);
}

async function countFilesRecursively(folder = '', depth = 0) {
  if (depth > 8) return 0;
  const bucket = client.storage.from('media');
  let total = 0;
  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await bucket.list(folder, {
      limit: 1000, offset, sortBy: { column: 'created_at', order: 'desc' }
    });
    if (error) throw error;
    const entries = data || [];
    for (const entry of entries) {
      if (entry.name === '.emptyFolderPlaceholder') continue;
      if (entry.id == null && !entry.metadata) {
        const path = folder ? folder + '/' + entry.name : entry.name;
        total += await countFilesRecursively(path, depth + 1);
      } else {
        total++;
      }
    }
    if (entries.length < 1000) break;
  }
  return total;
}

async function listImagesRecursively(folder = '', depth = 0) {
  if (depth > 6) return [];

  const bucket = client.storage.from('media');
  const images = [];

  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await bucket.list(folder, {
      limit: 1000,
      offset,
      sortBy: { column: 'created_at', order: 'desc' }
    });

    if (error) throw error;

    const entries = data || [];
    for (const entry of entries) {
      const path = folder ? folder + '/' + entry.name : entry.name;

      // Storage folders have no object id or file metadata.
      if (entry.id == null && !entry.metadata) {
        images.push(...await listImagesRecursively(path, depth + 1));
        continue;
      }

      if (entry.name === '.emptyFolderPlaceholder' || entry.name.startsWith('.emptyFolderPlaceholder/')) continue;

      const mime = entry.metadata?.mimetype || '';
      const isImage = mime.startsWith('image/') || isImageFile(entry.name);
      if (!isImage) continue;

      const { data: publicData } = bucket.getPublicUrl(path);
      images.push({
        name: path,
        url: publicData.publicUrl,
        createdAt: entry.created_at || entry.updated_at || null
      });
    }

    if (entries.length < 1000) break;
  }

  return images;
}

async function loadRecent() {
  const strip = $('.hero-recent');
  if (!strip) return;

  try {
    const images = await listImagesRecursively();
    images.sort((a, b) => new Date(b.createdAt || 0) - new Date(a.createdAt || 0));
    const latestImages = images.slice(0, 4);

    strip.innerHTML = '';

    for (const file of latestImages) {
      const el = createEl('div', { class: 'recent-item' });
      const img = document.createElement('img');
      img.src = file.url;
      img.alt = file.name.split('/').pop();
      img.loading = 'lazy';
      img.decoding = 'async';
      el.appendChild(img);

      on(el, 'click', () => {
        if (window.mkrzOpenLightbox) {
          window.mkrzOpenLightbox(false, file.url, file.name);
        }
      });

      strip.appendChild(el);
    }

    // Keep the four preview slots consistent when fewer than four images exist.
    for (let i = latestImages.length; i < 4; i++) {
      strip.appendChild(createEl('div', { class: 'recent-item empty' }));
    }
  } catch (err) {
    console.error('Recent images error:', err);
  }
}

async function loadLeader() {
  const section = $('#leaderSection');
  const card = $('#leaderCard');
  if (!section || !card) return;

  try {
    const { data } = await client
      .from('profiles')
      .select('*')
      .order('level', { ascending: false })
      .order('points', { ascending: false })
      .limit(1);

    if (!data || data.length === 0) return;

    const p = data[0];
    const avatarInner = p.avatar_url 
      ? `<img src="${escapeHtml(p.avatar_url)}" alt="" class="user-avatar-img">`
      : (p.username || '?').charAt(0).toUpperCase();

    card.innerHTML = `
      <div class="leader-avatar">
        <div class="avatar avatar-xl ${getAvatarRingClass(p.level)} ${p.avatar_url ? 'has-img' : ''}">${avatarInner}</div>
      </div>
      <div class="leader-info">
        <div class="leader-label">Current Crew Leader</div>
        <div class="leader-name">${escapeHtml(p.username)}</div>
        ${createLevelBadge(p.level, p.points)}
      </div>`;
    
    section.style.display = 'block';
  } catch (err) {
    console.error('Leader error:', err);
  }
}

export default { initHome };