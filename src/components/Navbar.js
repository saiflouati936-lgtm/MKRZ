/**
 * Navbar Component
 * Handles navigation, search, user menu, mobile menu
 */

import { createEl, on, $, $$, delegate, toggleClass, hasClass } from '../utils/dom.js';
import { escapeHtml, formatNumber } from '../utils/helpers.js';
import { getSupabaseClient } from '../services/supabase.js';
import { createLevelBadge, getAvatarRingClass } from '../services/levels.js';

const client = getSupabaseClient();

let searchDebounce = null;
let searchResults = [];

export function initNavbar() {
  const navbar = $('.navbar');
  if (!navbar) return;

  // Mobile menu toggle
  const navToggle = $('#navToggle');
  const navLinks = $('#navlinks');
  
  if (navToggle && navLinks) {
    on(navToggle, 'click', () => {
      toggleClass(navLinks, 'open');
      navToggle.setAttribute('aria-expanded', hasClass(navLinks, 'open'));
    });
    
    // Close on link click
    delegate(navLinks, '.nav-link', 'click', () => {
      navLinks.classList.remove('open');
      navToggle.setAttribute('aria-expanded', 'false');
    });
  }

  // Search functionality
  initSearch();

  // Notification dots
  initNotificationDots();

  // Keyboard navigation
  on(document, 'keydown', (e) => {
    if (e.key === 'Escape') {
      closeAllDropdowns();
      closeMobileMenu();
    }
  });
}

function initSearch() {
  const searchInput = $('#searchInput, .nav-search-input, .toolbar-search-input');
  if (!searchInput) return;

  on(searchInput, 'input', debounce(async (event) => {
    const query = event.target.value.trim().slice(0, 80);
    if (query.length < 2) {
      searchResults = [];
      clearSearchResults(searchInput);
      return;
    }

    const safeQuery = query.replace(/[,%_]/g, ' ');
    const currentQuery = query;
    showSearchLoading(searchInput);

    try {
      const [profilesRes, postsRes, uploadsRes] = await Promise.all([
        client.from('profiles').select('id,username,avatar_url').ilike('username', `%${safeQuery}%`).limit(5),
        client.from('posts').select('id,content,created_at,profiles(username)').ilike('content', `%${safeQuery}%`).order('created_at', { ascending: false }).limit(6),
        client.from('uploads').select('file_name,username').ilike('file_name', `%${safeQuery}%`).limit(5)
      ]);
      if (searchInput.value.trim().slice(0, 80) !== currentQuery) return;
      const error = profilesRes.error || postsRes.error || uploadsRes.error;
      if (error) throw error;
      searchResults = [
        ...(profilesRes.data || []).map(item => ({ type: 'member', title: item.username || 'Member', subtitle: 'MKRZ member', href: `friends.html#member-${encodeURIComponent(item.id)}` })),
        ...(postsRes.data || []).map(item => ({ type: 'post', title: (item.content || 'Media post').slice(0, 90), subtitle: `Post by ${item.profiles?.username || 'MKRZ member'}`, href: `index.html#post-${encodeURIComponent(item.id)}` })),
        ...(uploadsRes.data || []).map(item => ({ type: 'media', title: item.file_name, subtitle: `Gallery · ${item.username || 'Member'}`, href: `gallery.html?file=${encodeURIComponent(item.file_name)}` }))
      ];
      showSearchResults(searchInput, searchResults, query);
    } catch (error) {
      console.error('MKRZ search error:', error);
      showSearchMessage(searchInput, 'Search is temporarily unavailable.');
    }
  }, 280));

  on(searchInput, 'blur', () => setTimeout(() => clearSearchResults(searchInput), 220));
  on(searchInput, 'focus', () => {
    if (searchResults.length) showSearchResults(searchInput, searchResults, searchInput.value.trim());
  });
}

function showSearchLoading(input) {
  clearSearchResults(input);
  const dropdown = createEl('div', { class: 'search-results-dropdown', role: 'status' }, 'Searching MKRZ…');
  input.parentNode.appendChild(dropdown);
}

function showSearchMessage(input, message) {
  clearSearchResults(input);
  input.parentNode.appendChild(createEl('div', { class: 'search-results-dropdown', role: 'status' }, message));
}

function showSearchResults(input, results, query) {
  clearSearchResults(input);
  const dropdown = createEl('div', { class: 'search-results-dropdown', role: 'listbox', 'aria-label': 'Search results' });
  if (!results.length) {
    dropdown.appendChild(createEl('div', { class: 'search-empty' }, `No results for “${query}”`));
  } else {
    const groups = [
      ['member', 'People'],
      ['post', 'Posts'],
      ['media', 'Gallery']
    ];
    for (const [type, label] of groups) {
      const items = results.filter(item => item.type === type);
      if (!items.length) continue;
      dropdown.appendChild(createEl('div', { class: 'search-group-title' }, label));
      for (const item of items) {
        const link = createEl('a', { class: 'search-result-item', href: item.href, role: 'option' }, [
          createEl('span', { class: 'search-result-icon', 'aria-hidden': 'true' }, type === 'member' ? '◎' : type === 'post' ? '▤' : '▧'),
          createEl('span', { class: 'search-result-copy' }, [
            createEl('b', { class: 'search-result-name' }, escapeHtml(item.title)),
            createEl('small', { class: 'search-result-uploader' }, escapeHtml(item.subtitle))
          ])
        ]);
        dropdown.appendChild(link);
      }
    }
  }
  input.parentNode.appendChild(dropdown);
}

function clearSearchResults(input) {
  const existing = input.parentNode?.querySelector('.search-results-dropdown');
  if (existing) existing.remove();
}

function initNotificationDots() {
  // Gallery notification dot
  const galleryLink = $$('.nav-link[href="gallery.html"]')[0];
  if (galleryLink) {
    galleryLink.style.position = 'relative';
    const dot = createEl('span', { class: 'notification-dot' });
    galleryLink.appendChild(dot);
  }

  // Chat notification dot
  const chatBubble = $('.chat-bubble');
  if (chatBubble) {
    const dot = createEl('span', { class: 'notification-dot chat-dot' });
    chatBubble.appendChild(dot);
  }
}

function closeAllDropdowns() {
  $$('.user-dropdown.open, .dropdown-menu.open').forEach(el => el.classList.remove('open'));
  $$('[aria-expanded="true"]').forEach(el => el.setAttribute('aria-expanded', 'false'));
}

function closeMobileMenu() {
  const navLinks = $('#navlinks');
  const navToggle = $('#navToggle');
  if (navLinks?.classList.contains('open')) {
    navLinks.classList.remove('open');
    navToggle?.setAttribute('aria-expanded', 'false');
  }
}

// Debounce helper
function debounce(fn, delay) {
  let timeoutId;
  return (...args) => {
    clearTimeout(timeoutId);
    timeoutId = setTimeout(() => fn(...args), delay);
  };
}

// Export for global access
if (typeof window !== 'undefined') {
  window.initNavbar = initNavbar;
}

export default { initNavbar };