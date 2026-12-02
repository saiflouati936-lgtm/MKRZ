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

  on(searchInput, 'input', debounce(async (e) => {
    const query = e.target.value.trim().toLowerCase();
    
    if (query.length < 2) {
      clearSearchResults(searchInput);
      return;
    }

    try {
      const { data } = await client
        .from('uploads')
        .select('file_name, username')
        .ilike('file_name', `%${query}%`)
        .limit(10);
      
      searchResults = data || [];
      showSearchResults(searchInput, searchResults);
    } catch (err) {
      console.error('Search error:', err);
    }
  }, 300));

  // Hide results on blur (with delay for click)
  on(searchInput, 'blur', () => {
    setTimeout(() => clearSearchResults(searchInput), 200);
  });

  on(searchInput, 'focus', () => {
    if (searchResults.length > 0) {
      showSearchResults(searchInput, searchResults);
    }
  });
}

function showSearchResults(input, results) {
  clearSearchResults(input);
  
  if (results.length === 0) return;

  const dropdown = createEl('div', { class: 'search-results-dropdown' }, 
    results.map(item => createEl('a', {
      class: 'search-result-item',
      href: `gallery.html?file=${encodeURIComponent(item.file_name)}`,
      'data-file': item.file_name
    }, [
      createEl('span', { class: 'search-result-name' }, escapeHtml(item.file_name)),
      createEl('span', { class: 'search-result-uploader' }, `بواسطة ${escapeHtml(item.username)}`)
    ]))
  );

  input.parentNode.style.position = 'relative';
  input.parentNode.appendChild(dropdown);
  
  // Position dropdown
  requestAnimationFrame(() => {
    const rect = input.getBoundingClientRect();
    dropdown.style.top = `${rect.height + 4}px`;
    dropdown.style.insetInlineEnd = '0';
  });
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