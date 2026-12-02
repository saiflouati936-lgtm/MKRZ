/**
 * Lightbox Component
 * Full-screen media viewer with zoom, pan, reactions, comments
 */

import { createEl, on, $, $$, delegate, toggleClass, addClass, removeClass, animate } from '../utils/dom.js';
import { escapeHtml, isVideoFile } from '../utils/helpers.js';
import { getSupabaseClient } from '../services/supabase.js';

const client = getSupabaseClient();

let currentMedia = null;
let scale = 1;
let posX = 0;
let posY = 0;
let dragging = false;
let dragMoved = false;
let startX = 0;
let startY = 0;
let startPosX = 0;
let startPosY = 0;
let startDist = 0;
let startScale = 1;
let lastTap = 0;
let hintTimer = null;

export function initLightbox() {
  if (document.querySelector('.lightbox-overlay')) return; // Already initialized

  buildLightbox();
  bindLightboxEvents();
}

function buildLightbox() {
  const overlay = createEl('div', { class: 'lightbox-overlay' }, [
    createEl('button', { class: 'lightbox-close', 'aria-label': 'إغلاق' }, '✕'),
    createEl('div', { class: 'lightbox-stage' }),
    createEl('div', { class: 'lightbox-hint' }, 'اقرص بإصبعين للتكبير، أو اضغط مرتين'),
    createEl('div', { class: 'lightbox-uploader', id: 'lbUploader' }),
    createEl('div', { class: 'lightbox-bottom' }, [
      createEl('div', { class: 'lightbox-reactions', id: 'lbReactions' }),
      createEl('button', { class: 'lightbox-comments-toggle', id: 'lbCommentsToggle' }, [
        createEl('svg', { viewBox: '0 0 24 24', fill: 'none', stroke: 'currentColor', 'stroke-width': '2', width: '18', height: '18' }, [
          createEl('path', { d: 'M21 11.5a8.38 8.38 0 0 1-8.5 8.4 8.5 8.5 0 0 1-4-1L3 20l1.1-5.5A8.4 8.4 0 1 1 21 11.5z' })
        ]),
        ' التعليقات'
      ])
    ]),
    createEl('div', { class: 'lightbox-comments-panel', id: 'lbCommentsPanel' }, [
      createEl('div', { class: 'lightbox-comments-header' }, [
        createEl('span', { class: 'lightbox-comments-title' }, 'التعليقات'),
        createEl('button', { class: 'lightbox-comments-close', id: 'lbCommentsClose', 'aria-label': 'إغلاق' }, '✕')
      ]),
      createEl('div', { class: 'lightbox-comments-body', id: 'lbCommentsBody' })
    ])
  ]);

  document.body.appendChild(overlay);
}

function bindLightboxEvents() {
  const overlay = $('.lightbox-overlay');
  const stage = $('.lightbox-stage');
  const closeBtn = $('.lightbox-close');
  const hint = $('.lightbox-hint');
  const commentsToggle = $('#lbCommentsToggle');
  const commentsPanel = $('#lbCommentsPanel');
  const commentsClose = $('#lbCommentsClose');

  // Close handlers
  on(closeBtn, 'click', closeLightbox);
  on(overlay, 'click', (e) => {
    if (e.target === overlay && scale <= 1.01) closeLightbox();
  });
  on(document, 'keydown', (e) => {
    if (e.key === 'Escape' && overlay.classList.contains('open')) closeLightbox();
  });

  // Comments panel
  on(commentsToggle, 'click', () => addClass(commentsPanel, 'open'));
  on(commentsClose, 'click', () => removeClass(commentsPanel, 'open'));

  // Double tap/click to zoom
  on(stage, 'click', (e) => {
    if (dragMoved) { dragMoved = false; return; }
    const now = Date.now();
    if (now - lastTap < 320) {
      setZoom(scale > 1.01 ? 1 : 2.5);
    }
    lastTap = now;
  });

  // Wheel zoom (desktop)
  on(stage, 'wheel', (e) => {
    if (!currentMedia) return;
    e.preventDefault();
    setZoom(scale - e.deltaY * 0.0015);
  }, { passive: false });

  // Touch events
  on(stage, 'touchstart', (e) => {
    if (e.touches.length === 2) {
      startDist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      startScale = scale;
    } else if (e.touches.length === 1 && scale > 1.01) {
      dragging = true;
      dragMoved = false;
      startX = e.touches[0].clientX;
      startY = e.touches[0].clientY;
      startPosX = posX;
      startPosY = posY;
    }
  }, { passive: true });

  on(stage, 'touchmove', (e) => {
    if (e.touches.length === 2) {
      e.preventDefault();
      const dist = Math.hypot(
        e.touches[0].clientX - e.touches[1].clientX,
        e.touches[0].clientY - e.touches[1].clientY
      );
      setZoom(startScale * (dist / startDist));
    } else if (dragging && e.touches.length === 1) {
      e.preventDefault();
      const dx = e.touches[0].clientX - startX;
      const dy = e.touches[0].clientY - startY;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragMoved = true;
      posX = startPosX + dx;
      posY = startPosY + dy;
      applyTransform();
    }
  }, { passive: false });

  on(stage, 'touchend', () => {
    dragging = false;
    if (scale <= 1.01) resetTransform();
  });

  // Mouse drag (desktop)
  on(stage, 'mousedown', (e) => {
    if (scale <= 1.01) return;
    dragging = true;
    dragMoved = false;
    startX = e.clientX;
    startY = e.clientY;
    startPosX = posX;
    startPosY = posY;
    addClass(stage, 'dragging');
  });

  on(window, 'mousemove', (e) => {
    if (!dragging) return;
    const dx = e.clientX - startX;
    const dy = e.clientY - startY;
    if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragMoved = true;
    posX = startPosX + dx;
    posY = startPosY + dy;
    applyTransform();
  });

  on(window, 'mouseup', () => {
    dragging = false;
    removeClass(stage, 'dragging');
    if (scale <= 1.01) resetTransform();
  });
}

export function openLightbox(isVideo, src, fileName, uploaderName) {
  const stage = $('.lightbox-stage');
  const overlay = $('.lightbox-overlay');
  const uploaderSlot = $('#lbUploader');
  const reactionsSlot = $('#lbReactions');
  const hint = $('.lightbox-hint');
  const commentsPanel = $('#lbCommentsPanel');
  const commentsBody = $('#lbCommentsBody');

  // Reset state
  scale = 1;
  posX = 0;
  posY = 0;
  currentMedia = { isVideo, src, fileName, uploaderName };

  // Create media element
  stage.innerHTML = '';
  const media = document.createElement(isVideo ? 'video' : 'img');
  media.src = src;
  media.className = 'lightbox-media';
  if (isVideo) {
    media.controls = true;
    media.autoplay = true;
    media.playsInline = true;
  }
  stage.appendChild(media);

  // Update uploader info
  uploaderSlot.textContent = uploaderName ? `رفعها ${uploaderName}` : '';

  // Show lightbox
  overlay.classList.add('open');
  removeClass(commentsPanel, 'open');
  document.body.style.overflow = 'hidden';

  // Show hint
  hint.style.opacity = '1';
  hint.classList.remove('hidden');
  clearTimeout(hintTimer);
  hintTimer = setTimeout(() => {
    hint.style.opacity = '0';
    hint.classList.add('hidden');
  }, 2800);

  // Load reactions
  if (window.MKRZReactions && fileName) {
    reactionsSlot.innerHTML = '';
    window.MKRZReactions.fetchFor([fileName]).then(info => {
      reactionsSlot.appendChild(window.MKRZReactions.render(fileName, info[fileName], 'lg'));
    });
  }

  // Load comments
  if (window.MKRZComments && fileName) {
    window.MKRZComments.mount(commentsBody, fileName);
  }
}

function closeLightbox() {
  const overlay = $('.lightbox-overlay');
  const commentsPanel = $('#lbCommentsPanel');
  const stage = $('.lightbox-stage');
  const hint = $('.lightbox-hint');

  overlay.classList.remove('open');
  removeClass(commentsPanel, 'open');
  
  // Pause video
  const video = stage.querySelector('video');
  if (video) video.pause();

  // Unmount comments
  if (window.MKRZComments) window.MKRZComments.unmount();

  document.body.style.overflow = '';
  currentMedia = null;
  clearTimeout(hintTimer);
}

function setZoom(newScale) {
  scale = Math.min(4, Math.max(1, newScale));
  if (scale <= 1.01) {
    scale = 1;
    posX = 0;
    posY = 0;
  }
  applyTransform();
}

function applyTransform() {
  const media = $('.lightbox-media');
  const stage = $('.lightbox-stage');
  if (!media) return;
  
  media.style.transform = `translate(${posX}px, ${posY}px) scale(${scale})`;
  toggleClass(stage, 'zoomed', scale > 1.01);
}

function resetTransform() {
  scale = 1;
  posX = 0;
  posY = 0;
  applyTransform();
}

// Global access for other components
if (typeof window !== 'undefined') {
  window.mkrzOpenLightbox = openLightbox;
}

export default { initLightbox, openLightbox, closeLightbox };