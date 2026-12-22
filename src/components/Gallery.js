import { getSupabaseClient } from '../services/supabase.js';
import { escapeHtml, showToast, isVideoFile } from '../utils/helpers.js';

const client = getSupabaseClient();
let items = [];
let filter = 'all';
let query = '';

export async function initGallery() {
  const grid = document.getElementById('gallery');
  if (!grid) return;
  document.querySelectorAll('[data-filter]').forEach(button => button.addEventListener('click', () => {
    filter = button.dataset.filter || 'all';
    document.querySelectorAll('[data-filter]').forEach(item => {
      const active = item === button;
      item.classList.toggle('active', active);
      item.setAttribute('aria-checked', String(active));
    });
    render();
  }));
  document.querySelector('.toolbar-search-input')?.addEventListener('input', event => {
    query = event.target.value.trim().toLowerCase();
    render();
  });
  document.getElementById('fileInput')?.addEventListener('change', event => uploadFiles(event.currentTarget));
  await load();
}

async function load() {
  const grid = document.getElementById('gallery');
  grid.innerHTML = '<div class="empty-state">جاري تحميل الملفات...</div>';
  const { data, error } = await client.from('uploads')
    .select('file_name,user_id,username,created_at')
    .order('created_at', { ascending: false }).limit(1000);
  if (error) {
    console.error('MKRZ gallery:', error);
    grid.innerHTML = '<div class="empty-state">تعذر تحميل المعرض. حاول تحديث الصفحة.</div>';
    return;
  }
  items = (data || []).map(row => {
    const result = client.storage.from('media').getPublicUrl(row.file_name);
    return { ...row, url: result.data.publicUrl, video: isVideoFile(row.file_name) };
  });
  render();
}

function render() {
  const grid = document.getElementById('gallery');
  const visible = items.filter(item => {
    const matchesType = filter === 'all' || (filter === 'video' ? item.video : !item.video);
    const text = (item.file_name + ' ' + (item.username || '')).toLowerCase();
    return matchesType && (!query || text.includes(query));
  });
  if (!visible.length) {
    grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1">لا توجد ملفات تطابق هذا الاختيار.</div>';
    return;
  }
  grid.innerHTML = visible.map(item => `
    <article class="gallery-card" data-file="${escapeHtml(item.file_name)}">
      <div class="gallery-media">
        ${item.video ? `<video src="${escapeHtml(item.url)}" muted playsinline preload="metadata"></video><span class="gallery-play-badge" aria-hidden="true">▶</span>` : `<img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.file_name)}" loading="lazy">`}
      </div>
      <div class="gallery-info">
        <span class="gallery-info-name">${escapeHtml(item.file_name.split('/').pop())}</span>
        <span class="gallery-type-icon">${item.video ? 'فيديو' : 'صورة'} · ${escapeHtml(item.username || 'عضو')}</span>
        <div class="gallery-reactions" data-reactions-for="${escapeHtml(item.file_name)}"></div>
      </div>
    </article>`).join('');
  grid.querySelectorAll('.gallery-card').forEach(card => card.addEventListener('click', event => {
    if (event.target.closest('button')) return;
    const item = visible.find(entry => entry.file_name === card.dataset.file);
    if (item && window.mkrzOpenLightbox) window.mkrzOpenLightbox(item.video, item.url, item.file_name, item.username);
  }));
  if (window.MKRZReactions) visible.forEach(async item => {
    const slot = [...grid.querySelectorAll('[data-reactions-for]')].find(node => node.dataset.reactionsFor === item.file_name);
    if (!slot) return;
    const result = await window.MKRZReactions.fetchFor([item.file_name]);
    slot.replaceChildren(window.MKRZReactions.render(item.file_name, result[item.file_name], 'sm'));
  });
}

async function uploadFiles(input) {
  const files = [...(input.files || [])];
  if (!files.length) return;
  const { data: auth } = await client.auth.getSession();
  const user = auth.session?.user;
  if (!user) {
    showToast('تسجيل الدخول مطلوب', 'سجّل الدخول أولاً لرفع الملفات.', 'warning');
    window.MKRZAuth?.openLogin();
    input.value = '';
    return;
  }
  const { data: profile } = await client.from('profiles').select('username').eq('id', user.id).maybeSingle();
  let uploaded = 0;
  for (const file of files) {
    if (!file.type.startsWith('image/') && !file.type.startsWith('video/')) continue;
    const safeName = file.name.replaceAll(' ', '_').replace(/[^a-zA-Z0-9._-]/g, '_').slice(-90) || 'upload';
    const path = user.id + '/' + Date.now() + '-' + safeName;
    const { error: storageError } = await client.storage.from('media').upload(path, file, {
      cacheControl: '3600', upsert: false, contentType: file.type
    });
    if (storageError) {
      showToast('تعذر رفع الملف', storageError.message, 'error');
      continue;
    }
    const { error: rowError } = await client.from('uploads').insert({
      file_name: path, user_id: user.id, username: profile?.username || user.email || 'عضو'
    });
    if (rowError) {
      await client.storage.from('media').remove([path]);
      showToast('تعذر حفظ بيانات الملف', rowError.message, 'error');
      continue;
    }
    uploaded++;
  }
  input.value = '';
  await load();
  if (uploaded) showToast('تم الرفع', 'تم رفع ' + uploaded + ' ملف/ملفات.', 'success');
}

export default { initGallery };
