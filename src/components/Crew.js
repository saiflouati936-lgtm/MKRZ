import { getSupabaseClient } from '../services/supabase.js';
import { escapeHtml } from '../utils/helpers.js';
import { createLevelBadge, getAvatarRingClass } from '../services/levels.js';

const client = getSupabaseClient();

export async function initCrew() {
  const grid = document.getElementById('crewGrid');
  if (!grid) return;
  grid.innerHTML = '<div class="empty-state">جاري تحميل الأعضاء...</div>';
  const { data, error } = await client.from('profiles')
    .select('id,username,level,points,avatar_url,created_at')
    .order('level', { ascending: false }).order('points', { ascending: false });
  if (error) {
    console.error('MKRZ crew:', error);
    grid.innerHTML = '<div class="empty-state">تعذر تحميل الأعضاء حالياً.</div>';
    return;
  }
  if (!data?.length) {
    grid.innerHTML = '<div class="empty-state">لا يوجد أعضاء بعد.</div>';
    return;
  }
  grid.innerHTML = data.map(member => {
    const name = member.username || 'عضو';
    const avatar = member.avatar_url
      ? '<img src="' + escapeHtml(member.avatar_url) + '" alt="" class="user-avatar-img">'
      : escapeHtml(name.charAt(0));
    return '<article class="crew-card">' +
      '<div class="crew-avatar"><div class="avatar avatar-xl ' + getAvatarRingClass(member.level) + (member.avatar_url ? ' has-img' : '') + '">' + avatar + '</div></div>' +
      '<div class="crew-name">' + escapeHtml(name) + '</div>' +
      '<div class="crew-level">' + createLevelBadge(member.level, member.points) + '</div>' +
      '<p class="crew-bio">' + (member.level === 8 ? 'قائد الطاقم' : 'النقاط: ' + Number(member.points || 0).toLocaleString('ar')) + '</p>' +
      '</article>';
  }).join('');
}
export default { initCrew };
