import { getSupabaseClient } from '../services/supabase.js';
import { escapeHtml, showToast, isVideoFile, isImageFile } from '../utils/helpers.js';

const client = getSupabaseClient();
let items = [];
let filter = 'all';
let query = '';
let loading = false;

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

/**
 * Storage is the source of truth for media. Older uploads were saved directly
 * to the bucket without a matching row in public.uploads, so querying that
 * table alone silently hid most of the library.
 */
async function listFolderRecursively(folder = '', depth = 0) {
  if (depth > 6) return [];
  const collected = [];
  const bucket = client.storage.from('media');

  for (let offset = 0; ; offset += 1000) {
    const { data, error } = await bucket.list(folder, {
      limit: 1000,
      offset,
      sortBy: { column: 'created_at', order: 'desc' }
    });

    if (error) throw error;
    const entries = data || [];
    for (const entry of entries) {
      const path = folder ? folder + '/' + entry.name : entry.name;
      // Social-feed media belongs to its own feature, not the public gallery.
      // Keep the objects in Storage; only exclude them from this gallery view.
      if (path.startsWith('posts/') || path.startsWith('stories/')) continue;
      // Supabase represents folders as entries without an object id.
      if (entry.id == null && !entry.metadata) {
        const nested = await listFolderRecursively(path, depth + 1);
        collected.push(...nested);
        continue;
      }

      const mime = entry.metadata?.mimetype || '';
      const video = mime.startsWith('video/') || isVideoFile(entry.name);
      const image = mime.startsWith('image/') || isImageFile(entry.name);
      const emptyPlaceholder = entry.name === '.emptyFolderPlaceholder' || entry.name.startsWith('.emptyFolderPlaceholder/');
      if (emptyPlaceholder) continue;
      const kind = video ? 'video' : image ? 'image' : 'file';

      const { data: publicData } = bucket.getPublicUrl(path);
      collected.push({
        file_name: path,
        url: publicData.publicUrl,
        video,
        image,
        kind,
        created_at: entry.created_at || entry.updated_at || null,
        size: Number(entry.metadata?.size || 0),
        username: '',
        user_id: entry.owner_id || entry.owner || path.split('/')[0]
      });
    }

    if (entries.length < 1000) break;
  }

  return collected;
}

async function load() {
  if (loading) return;
  const grid = document.getElementById('gallery');
  if (!grid) return;
  loading = true;
  grid.innerHTML = '<div class="empty-state">Loading all files...</div>';

  try {
    const [storedFiles, uploadResult] = await Promise.all([
      listFolderRecursively(),
      client.from('uploads').select('file_name,user_id,username,created_at')
    ]);

    if (uploadResult.error) console.warn('Upload metadata unavailable; rendering directly from Storage:', uploadResult.error.message);

    const uploadMap = new Map((uploadResult.error ? [] : (uploadResult.data || [])).map(row => [row.file_name, row]));
    const ownerIds = [...new Set(storedFiles.map(file => file.user_id).filter(id => /^[0-9a-f-]{36}$/i.test(id || '')))];
    let profiles = [];
    if (ownerIds.length) {
      const profileResult = await client.from('profiles').select('id,username').in('id', ownerIds);
      if (!profileResult.error) profiles = profileResult.data || [];
    }
    const profileMap = new Map(profiles.map(profile => [profile.id, profile.username]));

    items = storedFiles.map(file => {
      const row = uploadMap.get(file.file_name);
      return {
        ...file,
        username: row?.username || profileMap.get(file.user_id) || 'Member',
        created_at: row?.created_at || file.created_at
      };
    }).sort((a, b) => new Date(b.created_at || 0) - new Date(a.created_at || 0));

    render();
  } catch (error) {
    console.error('MKRZ gallery load error:', error);
    grid.innerHTML = '<div class="empty-state gallery-load-error"><strong>Explore could not connect to media.</strong><span>Check your connection and try again.</span><button type="button" class="btn btn-primary" id="retryGallery">Try again</button></div>';
    grid.querySelector('#retryGallery')?.addEventListener('click', load, { once: true });
    showToast('Unable to load gallery', error.message || 'An unknown error occurred', 'error');
  } finally {
    loading = false;
  }
}

function render() {
  const grid = document.getElementById('gallery');
  if (!grid) return;
  const visible = items.filter(item => {
    const matchesType = filter === 'all' || item.kind === filter;
    const text = (item.file_name + ' ' + (item.username || '')).toLowerCase();
    return matchesType && (!query || text.includes(query));
  });

  let count = document.getElementById('galleryCount');
  if (!count) {
    count = document.createElement('p');
    count.id = 'galleryCount';
    count.className = 'gallery-count';
    count.setAttribute('aria-live', 'polite');
    grid.insertAdjacentElement('beforebegin', count);
  }
  const imageCount = items.filter(item => item.kind === 'image').length;
  const videoCount = items.filter(item => item.kind === 'video').length;
  const otherCount = items.filter(item => item.kind === 'file').length;
  count.textContent = `Total files: ${items.length} · Images: ${imageCount} · Videos: ${videoCount} · Other files: ${otherCount} · Showing: ${visible.length}`;

  if (!visible.length) {
    grid.innerHTML = '<div class="empty-state" style="grid-column:1/-1">No files match this selection.</div>';
    return;
  }

  grid.innerHTML = visible.map(item => `
    <article class="gallery-card" data-file="${escapeHtml(item.file_name)}">
      <div class="gallery-media">
        ${item.video
          ? `<video src="${escapeHtml(item.url)}" muted playsinline preload="metadata"></video><span class="gallery-play-badge" aria-hidden="true">▶</span>`
           : item.image
            ? `<img src="${escapeHtml(item.url)}" alt="${escapeHtml(item.file_name.split('/').pop())}" loading="lazy" decoding="async">`
            : `<a class="gallery-file-preview" href="${escapeHtml(item.url)}" target="_blank" rel="noopener noreferrer" download><span class="gallery-file-icon">📄</span><span>Open file</span></a>`}
      </div>
      <div class="gallery-info">
        <span class="gallery-info-name">${escapeHtml(item.file_name.split('/').pop())}</span>
        <span class="gallery-type-icon">${item.kind === 'video' ? 'Video' : item.kind === 'image' ? 'Image' : 'File'} · ${escapeHtml(item.username || 'Member')}</span>
        <div class="gallery-reactions" data-reactions-for="${escapeHtml(item.file_name)}"></div>
      </div>
    </article>`).join('');

  grid.querySelectorAll('.gallery-card').forEach(card => card.addEventListener('click', event => {
    if (event.target.closest('button, a')) return;
    const item = visible.find(entry => entry.file_name === card.dataset.file);
    if (item && item.kind !== 'file' && window.mkrzOpenLightbox) {
      window.mkrzOpenLightbox(item.video, item.url, item.file_name, item.username);
    }
  }));

  if (window.MKRZReactions) {
    visible.filter(item => item.kind !== 'file').forEach(async item => {
      const slot = [...grid.querySelectorAll('[data-reactions-for]')].find(node => node.dataset.reactionsFor === item.file_name);
      if (!slot) return;
      const result = await window.MKRZReactions.fetchFor([item.file_name]);
      if (slot.isConnected) slot.replaceChildren(window.MKRZReactions.render(item.file_name, result[item.file_name], 'sm'));
    });
  }
}

async function uploadFiles(input) {
  const files = [...(input.files || [])];
  if (!files.length) return;
  const { data: auth } = await client.auth.getSession();
  const user = auth.session?.user;
  if (!user) {
    showToast('Sign-in required', 'Please sign in before uploading files.', 'warning');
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
    if (file.size > 50 * 1024 * 1024) { showToast('File too large', 'Each image or video must be 50 MB or smaller.', 'warning'); continue; }
    const { error: storageError } = await client.storage.from('media').upload(path, file, {
      cacheControl: '3600', upsert: false, contentType: file.type
    });
    if (storageError) {
      showToast('Upload failed', storageError.message, 'error');
      continue;
    }
    uploaded++;
    const { error: rowError } = await client.from('uploads').insert({
      file_name: path, user_id: user.id, username: profile?.username || user.email || 'Member'
    });
    if (rowError) {
      // Keep the uploaded object. The gallery now reads from Storage directly,
      // so a metadata insert failure must never erase the user's media.
      console.error('Upload metadata insert failed:', rowError);
      showToast('File uploaded with a warning', 'The file is saved, but its additional metadata could not be saved.', 'warning');
    }
  }

  input.value = '';
  await load();
  if (uploaded) showToast('Upload complete', 'Uploaded ' + uploaded + ' file(s).', 'success');
}

export default { initGallery };
