/**
 * Comments Component
 * Handles comments on media files in lightbox
 */

import { createEl, on, $, delegate } from '../utils/dom.js';
import { escapeHtml, formatRelativeTime, showToast } from '../utils/helpers.js';
import { formatUserText } from '../utils/richText.js';
import { getSupabaseClient } from '../services/supabase.js';

const client = getSupabaseClient();

let commentsChannel = null;
let currentFileName = null;

export const MKRZComments = {
  /**
   * Mount comments for a file
   */
  async mount(container, fileName) {
    currentFileName = fileName;
    container.innerHTML = `
      <div class="comment-list" id="cmtList"><div class="comment-empty">Loading...</div></div>
      <div class="comment-input-row" id="cmtInputRow"></div>
    `;
    
    const list = $('#cmtList', container);
    const inputRow = $('#cmtInputRow', container);
    
    await renderInput(inputRow, fileName);
    await loadComments(list, fileName);
    
    // Subscribe to real-time
    subscribeToComments(fileName, list);
  },

  /**
   * Unmount comments
   */
  unmount() {
    if (commentsChannel) {
      client.removeChannel(commentsChannel);
      commentsChannel = null;
    }
    currentFileName = null;
  }
};

async function loadComments(list, fileName) {
  const { data, error } = await client
    .from('comments')
    .select('*')
    .eq('file_name', fileName)
    .order('created_at', { ascending: true });

  if (error || !data || data.length === 0) {
    list.innerHTML = `<div class="comment-empty">${error ? 'Unable to load comments' : 'Be the first to comment'}</div>`;
    return;
  }

  list.innerHTML = data.map(comment => `
    <div class="comment-item" data-id="${comment.id}">
      <b>${escapeHtml(comment.username)}</b>
      <span>${formatUserText(comment.content)}</span>
      <time class="comment-time" datetime="${comment.created_at}">${formatRelativeTime(comment.created_at)}</time>
    </div>
  `).join('');
  
  list.scrollTop = list.scrollHeight;
}

async function renderInput(inputRow, fileName) {
  const session = (await client.auth.getSession()).data.session;
  
  if (!session) {
    inputRow.innerHTML = `
      <button class="btn btn-primary comment-login" style="width:100%">Sign in to comment</button>
    `;
    on(inputRow.querySelector('.comment-login'), 'click', () => {
      if (window.MKRZAuth) window.MKRZAuth.openLogin();
    });
    return;
  }

  inputRow.innerHTML = `
    <input type="text" id="cmtInput" class="comment-input" placeholder="Write a comment..." maxlength="300">
    <button id="cmtSend" class="comment-submit" aria-label="Send">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20">
        <line x1="22" y1="2" x2="11" y2="13"/>
        <polygon points="22 2 15 22 11 13 2 9 22 2"/>
      </svg>
    </button>
  `;

  const input = $('#cmtInput', inputRow);
  const sendBtn = $('#cmtSend', inputRow);

  async function send() {
    const content = input.value.trim();
    if (!content) return;
    
    const profile = (await client.auth.getSession()).data.session?.user;
    const username = profile?.user_metadata?.username || profile?.email;
    
    input.value = '';
    sendBtn.disabled = true;
    
    const { error } = await client.from('comments').insert({
      file_name: fileName,
      user_id: session.user.id,
      username,
      content
    });
    
    sendBtn.disabled = false;
    
    if (error) {
      showToast('Error', 'Unable to send comment: ' + error.message, 'error');
    }
  }

  on(sendBtn, 'click', send);
  on(input, 'keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      send();
    }
  });
}

function subscribeToComments(fileName, list) {
  if (commentsChannel) {
    client.removeChannel(commentsChannel);
  }
  
  commentsChannel = client
    .channel(`comments:${fileName}`)
    .on('postgres_changes', {
      event: 'INSERT',
      schema: 'public',
      table: 'comments',
      filter: `file_name=eq.${fileName}`
    }, (payload) => {
      const empty = list.querySelector('.comment-empty');
      if (empty) empty.remove();
      
      const comment = payload.new;
      list.insertAdjacentHTML('beforeend', `
        <div class="comment-item" data-id="${comment.id}">
          <b>${escapeHtml(comment.username)}</b>
          <span>${formatUserText(comment.content)}</span>
          <time class="comment-time" datetime="${comment.created_at}">${formatRelativeTime(comment.created_at)}</time>
        </div>
      `);
      list.scrollTop = list.scrollHeight;
    })
    .subscribe();
}

// Global access
if (typeof window !== 'undefined') {
  window.MKRZComments = MKRZComments;
}

export default MKRZComments;