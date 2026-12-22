/**
 * Level System Configuration
 * Inspired by Blood Strike ranking system
 * Levels 1-7 earned automatically through participation
 * Level 8 (King) reserved for manual assignment only
 */

export const LEVELS = {
  1: { name: 'Bronze', minPoints: 0, color: '#c98a4e', icon: '🥉' },
  2: { name: 'Silver', minPoints: 50, color: '#b8c0cc', icon: '🥈' },
  3: { name: 'Gold', minPoints: 150, color: '#ffd700', icon: '🥇' },
  4: { name: 'Platinum', minPoints: 450, color: '#6fd8c4', icon: '💎' },
  5: { name: 'Diamond', minPoints: 1350, color: '#4fc3f7', icon: '💠' },
  6: { name: 'Master', minPoints: 4050, color: '#a855f7', icon: '🔮' },
  7: { name: 'Legend', minPoints: 12150, color: '#ff5a1a', icon: '🔥', fire: true },
  8: { name: 'King', minPoints: null, color: '#ffd76a', icon: '👑', crown: true, fire: true }
};

export const LEVEL_FLAME_SVG = `<svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" style="margin-inline-end:3px"><path d="M12 2c1.2 3.3-2.8 4.4-2.8 8.2a2.8 2.8 0 0 0 5.6 0c0-1-.4-1.8-.9-2.3.6 2.7 2.9 3.4 2.9 6.1a5 5 0 0 1-10 0C6.8 8.5 10 7 12 2z"/></svg>`;

export const LEVEL_CROWN_SVG = `<svg width="11" height="11" viewBox="0 0 24 24" fill="currentColor" style="margin-inline-end:3px"><path d="M3 17l1.5-9L9 12l3-7 3 7 4.5-4L21 17H3z"/></svg>`;

/**
 * Generate level badge HTML
 * @param {number} level - User level (1-8)
 * @param {number} points - User points
 * @returns {string} HTML string for level badge
 */
export function createLevelBadge(level, points) {
  const lvl = LEVELS[level] || LEVELS[1];
  const icon = (lvl.crown ? LEVEL_CROWN_SVG : '') + (lvl.fire ? LEVEL_FLAME_SVG : '');
  const next = LEVELS[level + 1];
  const title = (typeof points === 'number' && next)
    ? `${points.toLocaleString('en-US')} points — need ${next.minPoints.toLocaleString('en-US')} for rank ${next.name}`
    : '';
  return `<span class="level-badge level-${level}" ${title ? `title="${title}"` : ''}>${icon}${lvl.name}</span>`;
}

/**
 * Get level from points
 * @param {number} points - User points
 * @returns {number} Level (1-7)
 */
export function getLevelFromPoints(points) {
  for (let i = 7; i >= 1; i--) {
    if (points >= LEVELS[i].minPoints) return i;
  }
  return 1;
}

/**
 * Get points needed for next level
 * @param {number} level - Current level
 * @param {number} points - Current points
 * @returns {number|null} Points needed or null if max level
 */
export function getPointsToNextLevel(level, points) {
  const next = LEVELS[level + 1];
  if (!next || next.minPoints === null) return null;
  return Math.max(0, next.minPoints - points);
}

/**
 * Get level progress percentage
 * @param {number} level - Current level
 * @param {number} points - Current points
 * @returns {number} Progress percentage (0-100)
 */
export function getLevelProgress(level, points) {
  const current = LEVELS[level];
  const next = LEVELS[level + 1];
  if (!next || next.minPoints === null) return 100;
  const progress = (points - current.minPoints) / (next.minPoints - current.minPoints);
  return Math.min(100, Math.max(0, progress * 100));
}

/**
 * Get avatar ring class for level
 * @param {number} level - User level
 * @returns {string} CSS class name
 */
export function getAvatarRingClass(level) {
  return `avatar-ring avatar-ring-${Math.min(8, Math.max(1, level))}`;
}

/**
 * Format points with locale
 * @param {number} points - Points to format
 * @returns {string} Formatted points
 */
export function formatPoints(points) {
  return points.toLocaleString('en-US');
}

export default {
  LEVELS,
  createLevelBadge,
  getLevelFromPoints,
  getPointsToNextLevel,
  getLevelProgress,
  getAvatarRingClass,
  formatPoints
};

// Global for backward compatibility
if (typeof window !== 'undefined') {
  window.MKRZ_LEVELS = LEVELS;
}