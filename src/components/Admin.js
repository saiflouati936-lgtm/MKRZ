import { getSupabaseClient } from '../services/supabase.js';
import { escapeHtml, showToast } from '../utils/helpers.js';
import { createLevelBadge } from '../services/levels.js';

const client = getSupabaseClient();

export async function initAdmin() {
  const guard = document.getElementById('adminGuard');
  const content = document.getElementById('adminContent');
  if (!guard || !content) return;
  const { data: auth } = await client.auth.getSession();
  if (!auth.session) {
    guard.textContent = 'Sign in with an administrator account to access the dashboard.';
    return;
  }
  const { data: profile, error } = await client.from('profiles')
    .select('level').eq('id', auth.session.user.id).maybeSingle();
  if (error || profile?.level !== 8) {
    guard.textContent = 'You do not have permission to access the dashboard.';
    return;
  }
  guard.hidden = true;
  guard.style.display = 'none';
  content.style.display = 'block';
  await refresh();
}

async function refresh() {
  const [members, uploads, messages] = await Promise.all([
    client.from('profiles').select('id,username,level,points').order('level', { ascending: false }).order('points', { ascending: false }),
    client.from('uploads').select('file_name,username,created_at').order('created_at', { ascending: false }).limit(50),
    client.from('messages').select('username,content,created_at').order('created_at', { ascending: false }).limit(20)
  ]);
  document.getElementById('statMembers').textContent = members.data?.length ?? '—';
  document.getElementById('statFiles').textContent = uploads.data?.length ?? '—';
  document.getElementById('statMessages').textContent = messages.data?.length ?? '—';
  const box = document.getElementById('membersTable');
  box.innerHTML = (members.data || []).map(member =>
    '<div class="admin-row"><span><b>' + escapeHtml(member.username || 'Member') + '</b><br><small>' +
    createLevelBadge(member.level, member.points) + ' · ' + Number(member.points || 0).toLocaleString('en-US') + ' points</small></span>' +
    '<label>Level <select data-member-id="' + member.id + '" aria-label="Change level">' +
    [1,2,3,4,5,6,7].map(level => '<option value="' + level + '"' + (member.level === level ? ' selected' : '') + '>' + level + '</option>').join('') +
    '</select></label></div>'
  ).join('') || '<p class="admin-row">No members.</p>';
  box.querySelectorAll('select[data-member-id]').forEach(select => select.addEventListener('change', async () => {
    const { error } = await client.rpc('set_member_level', {
      target_id: select.dataset.memberId, new_level: Number(select.value)
    });
    if (error) {
      showToast('Unable to change level', error.message, 'error');
      await refresh();
      return;
    }
    showToast('Done', 'Member level updated.', 'success');
    await refresh();
  }));
  document.getElementById('filesTable').innerHTML = (uploads.data || []).map(file =>
    '<div class="admin-row"><span>' + escapeHtml(file.file_name) + '</span><small>' + escapeHtml(file.username || 'Member') + '</small></div>'
  ).join('') || '<p class="admin-row">No files.</p>';
  document.getElementById('messagesTable').innerHTML = (messages.data || []).map(message =>
    '<div class="admin-row"><span><b>' + escapeHtml(message.username || 'Member') + '</b><br>' + escapeHtml(message.content || '') + '</span></div>'
  ).join('') || '<p class="admin-row">No messages.</p>';
}
export default { initAdmin };
