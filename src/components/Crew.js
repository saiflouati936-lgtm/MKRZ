import { getSupabaseClient } from '../services/supabase.js';
import { escapeHtml } from '../utils/helpers.js';
import { createLevelBadge, getAvatarRingClass } from '../services/levels.js';

const client = getSupabaseClient();

export async function initCrew() {
  const grid = document.getElementById('crewGrid');
  if (!grid) return;
  grid.innerHTML = '<div class="empty-state">Loading members...</div>';
  const { data, error } = await client.from('profiles')
    .select('id,username,level,points,avatar_url,created_at')
    .order('level', { ascending: false }).order('points', { ascending: false });
  if (error) {
    console.error('MKRZ crew:', error);
    grid.innerHTML = '<div class="empty-state">Unable to load members right now.</div>';
    return;
  }
  if (!data?.length) {
    grid.innerHTML = '<div class="empty-state">No members yet.</div>';
    return;
  }
  grid.innerHTML = data.map(member => {
    const name = member.username || 'Member';
    const avatar = member.avatar_url
      ? '<img src="' + escapeHtml(member.avatar_url) + '" alt="" class="user-avatar-img">'
      : escapeHtml(name.charAt(0));
    return '<article class="crew-card" id="member-' + escapeHtml(member.id) + '">' +
      '<a class="crew-profile-link" href="profile.html?id=' + encodeURIComponent(member.id) + '" aria-label="View ' + escapeHtml(name) + ' profile">' +
      '<div class="crew-avatar"><div class="avatar avatar-xl ' + getAvatarRingClass(member.level) + (member.avatar_url ? ' has-img' : '') + '">' + avatar + '</div></div>' +
      '<div class="crew-name">' + escapeHtml(name) + '</div>' +
      '<div class="crew-level">' + createLevelBadge(member.level, member.points) + '</div>' +
      '<p class="crew-bio">' + (member.level === 8 ? 'Crew Leader' : 'Points: ' + Number(member.points || 0).toLocaleString('en-US')) + '</p>' +
      '<span class="crew-view-profile">View profile →</span></a>' +
      '</article>';
  }).join('');
}
export default { initCrew };
