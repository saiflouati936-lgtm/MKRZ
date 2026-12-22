/**
 * Home Page Component
 * Hero section, stats, leader, recent media preview
 */

import { createEl, on, $, $$ } from '../utils/dom.js';
import { escapeHtml, formatNumber, showToast } from '../utils/helpers.js';
import { getSupabaseClient } from '../services/supabase.js';
import { createLevelBadge, getAvatarRingClass } from '../services/levels.js';

const client = getSupabaseClient();

export async function initHome() {
  // Particles
  initParticles();

  // Load stats
  await loadStats();

  // Load recent media
  await loadRecent();

  // Load leader
  await loadLeader();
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
      client.storage.from('media').list('', { limit: 1000 }),
      client.from('messages').select('*', { count: 'exact', head: true })
    ]);

    const fileCount = (filesRes.data || []).filter(f => f.id).length;
    animateCount($('#statFilesHome'), fileCount);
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

async function loadRecent() {
  const strip = $('#recentStrip');
  if (!strip) return;

  try {
    const { data } = await client.storage
      .from('media')
      .list('', { limit: 4, sortBy: { column: 'created_at', order: 'desc' } });

    const files = (data || []).filter(f => f.id);
    if (files.length === 0) return;

    strip.innerHTML = '';

    for (const file of files) {
      const { data: pub } = client.storage.from('media').getPublicUrl(file.name);
      const isVideo = ['mp4', 'webm', 'mov', 'mkv', 'avi'].includes(file.name.split('.').pop().toLowerCase());
      
      const el = createEl('div', { class: 'recent-item' });
      el.innerHTML = isVideo
        ? `<video src="${pub.publicUrl}" muted playsinline></video>`
        : `<img src="${pub.publicUrl}" alt="" loading="lazy">`;
      
      on(el, 'click', () => {
        if (window.mkrzOpenLightbox) {
          window.mkrzOpenLightbox(isVideo, pub.publicUrl, file.name);
        }
      });
      
      strip.appendChild(el);
    }
  } catch (err) {
    console.error('Recent error:', err);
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
      ? `<img src="${p.avatar_url}" alt="" class="user-avatar-img">`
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