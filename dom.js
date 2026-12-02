/**
 * DOM Utilities
 * Lightweight helpers for DOM manipulation
 */

/**
 * Query selector with optional context
 */
export function $(selector, context = document) {
  return context.querySelector(selector);
}

/**
 * Query selector all with optional context
 */
export function $$(selector, context = document) {
  return Array.from(context.querySelectorAll(selector));
}

/**
 * Create element with attributes and children
 */
export function createEl(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  
  Object.entries(attrs).forEach(([key, value]) => {
    if (key === 'class') {
      el.className = value;
    } else if (key === 'style' && typeof value === 'object') {
      Object.assign(el.style, value);
    } else if (key.startsWith('on') && typeof value === 'function') {
      const event = key.slice(2).toLowerCase();
      el.addEventListener(event, value);
    } else if (key === 'dataset' && typeof value === 'object') {
      Object.assign(el.dataset, value);
    } else if (key === 'html') {
      el.innerHTML = value;
    } else {
      el.setAttribute(key, value);
    }
  });
  
  children.flat().forEach(child => {
    if (child === null || child === undefined) return;
    if (typeof child === 'string' || typeof child === 'number') {
      el.appendChild(document.createTextNode(child));
    } else if (child instanceof Node) {
      el.appendChild(child);
    } else if (Array.isArray(child)) {
      child.forEach(c => el.appendChild(c instanceof Node ? c : document.createTextNode(c)));
    }
  });
  
  return el;
}

/**
 * Add event listener with automatic cleanup
 */
export function on(el, event, selector, handler) {
  if (typeof selector === 'function') {
    handler = selector;
    selector = null;
  }
  
  const listener = selector 
    ? (e) => {
        const target = e.target.closest(selector);
        if (target && el.contains(target)) handler.call(target, e);
      }
    : handler;
  
  el.addEventListener(event, listener);
  return () => el.removeEventListener(event, listener);
}

/**
 * One-time event listener
 */
export function once(el, event, handler) {
  const listener = (...args) => {
    el.removeEventListener(event, listener);
    handler(...args);
  };
  el.addEventListener(event, listener);
  return listener;
}

/**
 * Delegate event to parent
 */
export function delegate(parent, selector, event, handler) {
  return on(parent, event, selector, handler);
}

/**
 * Toggle class
 */
export function toggleClass(el, className, force) {
  return el.classList.toggle(className, force);
}

/**
 * Check if element has class
 */
export function hasClass(el, className) {
  return el.classList.contains(className);
}

/**
 * Add class
 */
export function addClass(el, className) {
  el.classList.add(className);
}

/**
 * Remove class
 */
export function removeClass(el, className) {
  el.classList.remove(className);
}

/**
 * Get/Set data attribute
 */
export function data(el, key, value) {
  if (value === undefined) {
    return el.dataset[key];
  }
  el.dataset[key] = value;
  return el;
}

/**
 * Get closest parent matching selector
 */
export function closest(el, selector) {
  return el.closest(selector);
}

/**
 * Get siblings
 */
export function siblings(el) {
  return Array.from(el.parentNode.children).filter(child => child !== el);
}

/**
 * Get index of element among siblings
 */
export function index(el) {
  return Array.from(el.parentNode.children).indexOf(el);
}

/**
 * Remove element
 */
export function remove(el) {
  el.remove();
}

/**
 * Empty element
 */
export function empty(el) {
  el.innerHTML = '';
}

/**
 * Replace element
 */
export function replace(oldEl, newEl) {
  oldEl.parentNode.replaceChild(newEl, oldEl);
}

/**
 * Insert after
 */
export function insertAfter(newEl, referenceEl) {
  referenceEl.parentNode.insertBefore(newEl, referenceEl.nextSibling);
}

/**
 * Insert before
 */
export function insertBefore(newEl, referenceEl) {
  referenceEl.parentNode.insertBefore(newEl, referenceEl);
}

/**
 * Wrap element
 */
export function wrap(el, wrapper) {
  el.parentNode.insertBefore(wrapper, el);
  wrapper.appendChild(el);
}

/**
 * Unwrap element
 */
export function unwrap(el) {
  const parent = el.parentNode;
  while (el.firstChild) {
    parent.insertBefore(el.firstChild, el);
  }
  parent.removeChild(el);
}

/**
 * Get element dimensions
 */
export function getDimensions(el) {
  const rect = el.getBoundingClientRect();
  return {
    width: rect.width,
    height: rect.height,
    top: rect.top,
    left: rect.left,
    right: rect.right,
    bottom: rect.bottom
  };
}

/**
 * Check if element is visible
 */
export function isVisible(el) {
  return !!(el.offsetWidth || el.offsetHeight || el.getClientRects().length);
}

/**
 * Scroll to element
 */
export function scrollTo(el, options = {}) {
  el.scrollIntoView({ behavior: 'smooth', block: 'nearest', ...options });
}

/**
 * Get computed style
 */
export function getStyle(el, prop) {
  return getComputedStyle(el)[prop];
}

/**
 * Set styles
 */
export function setStyle(el, styles) {
  Object.assign(el.style, styles);
}

/**
 * Animation helper
 */
export function animate(el, keyframes, options = {}) {
  return el.animate(keyframes, {
    duration: 300,
    easing: 'cubic-bezier(0.4, 0, 0.2, 1)',
    ...options
  });
}

/**
 * Fade in
 */
export function fadeIn(el, duration = 300) {
  return animate(el, [
    { opacity: 0 },
    { opacity: 1 }
  ], { duration });
}

/**
 * Fade out
 */
export function fadeOut(el, duration = 300) {
  return animate(el, [
    { opacity: 1 },
    { opacity: 0 }
  ], { duration }).finished.then(() => {
    el.style.display = 'none';
  });
}

/**
 * Slide down
 */
export function slideDown(el, duration = 300) {
  el.style.display = '';
  const height = el.scrollHeight;
  el.style.height = '0';
  el.style.overflow = 'hidden';
  
  return animate(el, [
    { height: '0' },
    { height: `${height}px` }
  ], { duration }).finished.then(() => {
    el.style.height = '';
    el.style.overflow = '';
  });
}

/**
 * Slide up
 */
export function slideUp(el, duration = 300) {
  const height = el.scrollHeight;
  el.style.height = `${height}px`;
  el.style.overflow = 'hidden';
  
  return animate(el, [
    { height: `${height}px` },
    { height: '0' }
  ], { duration }).finished.then(() => {
    el.style.display = 'none';
    el.style.height = '';
    el.style.overflow = '';
  });
}

/**
 * Wait for element to exist
 */
export function waitForElement(selector, timeout = 5000) {
  return new Promise((resolve, reject) => {
    const el = document.querySelector(selector);
    if (el) return resolve(el);
    
    const observer = new MutationObserver(() => {
      const el = document.querySelector(selector);
      if (el) {
        observer.disconnect();
        resolve(el);
      }
    });
    
    observer.observe(document.body, { childList: true, subtree: true });
    
    setTimeout(() => {
      observer.disconnect();
      reject(new Error(`Element ${selector} not found within ${timeout}ms`));
    }, timeout);
  });
}

/**
 * Match media query
 */
export function matchMedia(query) {
  return window.matchMedia(query).matches;
}

/**
 * On media query change
 */
export function onMediaChange(query, handler) {
  const mql = window.matchMedia(query);
  const listener = (e) => handler(e.matches);
  mql.addEventListener('change', listener);
  return () => mql.removeEventListener('change', listener);
}

export default {
  $,
  $$,
  createEl,
  on,
  once,
  delegate,
  toggleClass,
  hasClass,
  addClass,
  removeClass,
  data,
  closest,
  siblings,
  index,
  remove,
  empty,
  replace,
  insertAfter,
  insertBefore,
  wrap,
  unwrap,
  getDimensions,
  isVisible,
  scrollTo,
  getStyle,
  setStyle,
  animate,
  fadeIn,
  fadeOut,
  slideDown,
  slideUp,
  waitForElement,
  matchMedia,
  onMediaChange
};