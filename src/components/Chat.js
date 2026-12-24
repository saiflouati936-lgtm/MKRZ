/**
 * Chat Widget Component
 * Floating chat panel with real-time messages, replies, quotes
 */

import { createEl, on, $, $$, delegate, toggleClass, addClass, removeClass } from '../utils/dom.js';
import { escapeHtml, formatRelativeTime, showToast } from '../utils/helpers.js';
import { formatUserText } from '../utils/richText.js';
import { getSupabaseClient } from '../services/supabase.js';
import { createLevelBadge } from '../services/levels.js';
import { onAuthChange } from '../services/auth.js';

const client = getSupabaseClient();

let panelOpen = false;
let currentUserId = null;
let replyingTo = null;
let messagesChannel = null;

export function initChat() {
  if (document.querySelector('.chat-bubble')) return; // Already initialized

  buildChatWidget();
  bindChatEvents();
}

function buildChatWidget() {
  // Chat bubble button
  const bubble = createEl('button', {
    class: 'chat-bubble',
    'aria-label': 'Chat',
    title: 'Chat',
    html: '<svg viewBox="0 0 24 24" fill="none" stroke="#fff" stroke-width="2" width="24" height="24"><path d="M21 11.5a8.38 8.38 0 0 1-8.5 8.4 8.5 8.5 0 0 1-4-1L3 20l1.1-5.5A8.4 8.4 0 1 1 21 11.5z"/></svg>'
  });
  document.body.appendChild(bubble);

  // Chat panel
  const panel = createEl('div', { class: 'chat-panel' }, [
    createEl('div', { class: 'chat-header' }, [
      createEl('span', { class: 'chat-title' }, 'MKRZ Chat'),
      createEl('button', { class: 'chat-close', 'aria-label': 'Close' }, '✕')
    ]),
    createEl('div', { class: 'chat-body', id: 'chatBody' }),
    createEl('div', { class: 'chat-reply-bar', id: 'chatReplyBar' }),
    createEl('div', { class: 'chat-input-row', id: 'chatInputRow' })
  ]);
  document.body.appendChild(panel);

  // Store references
  window.chatBubble = bubble;
  window.chatPanel = panel;
}

function bindChatEvents() {
  const bubble = $('.chat-bubble');
  const panel = $('.chat-panel');
  const closeBtn = $('.chat-close');
  const body = $('#chatBody');
  const replyBar = $('#chatReplyBar');
  const inputRow = $('#chatInputRow');

  // Toggle panel
  on(bubble, 'click', () => {
    panelOpen = !panelOpen;
    toggleClass(panel, 'open', panelOpen);
    if (panelOpen) openChat();
  });

  on(closeBtn, 'click', () => {
    panelOpen = false;
    removeClass(panel, 'open');
  });

  // Click outside to close
  on(document, 'click', (e) => {
    if (panelOpen && !panel.contains(e.target) && !bubble.contains(e.target)) {
      panelOpen = false;
      removeClass(panel, 'open');
    }
  });
}

async function openChat() {
  await renderInputRow();
  renderReplyBar();
  
  const body = $('#chatBody');
  const session = (await client.auth.getSession()).data.session;
  currentUserId = session?.user?.id || null;
  
  if (!session) {
    body.innerHTML = '<div class="chat-empty">Sign in to view and join the chat</div>';
    return;
  }

  body.innerHTML = '<div class="chat-empty">Loading...</div>';
  
  const { data, error } = await client
    .from('messages')
    .select('*')
    .order('created_at', { ascending: false })
    .limit(50);

  if (error) {
    body.innerHTML = '<div class="chat-empty">Unable to load chat</div>';
    return;
  }

  body.innerHTML = data.length
    ? [...data].reverse().map(createMessageMarkup).join('')
    : '<div class="chat-empty">No messages yet — start the conversation</div>';
  
  body.scrollTop = body.scrollHeight;
  wireMessageButtons();

  // Subscribe to real-time
  if (!messagesChannel) subscribeToMessages(body);
}

function createMessageMarkup(msg) {
  const canDelete = window.MKRZAuth?.isAdmin?.() || false;
  const isOwn = !!currentUserId && msg.user_id === currentUserId;
  
  const quoted = msg.reply_to_id
    ? `<div class="chat-quote">
         <span class="chat-quote-author">${escapeHtml(msg.reply_to_username || '')}</span>
         <span class="chat-quote-content">${escapeHtml((msg.reply_to_content || '').slice(0, 80))}</span>
       </div>`
    : '';

  return `
    <div class="chat-msg${isOwn ? ' own' : ''}" data-id="${msg.id}">
      ${quoted}
      <div class="chat-message-header">
        <b class="chat-message-author">${escapeHtml(msg.username)}</b>
        <span class="chat-message-time">${formatRelativeTime(msg.created_at)}</span>
        <span class="chat-message-actions">
          <button class="chat-reply-btn" data-id="${msg.id}" data-username="${escapeHtml(msg.username)}" title="Reply">
            <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="16" height="16"><path d="M17 9l-5 5 5-5"/><path d="M3 11h12a4 4 0 0 1 0 8h-1"/></svg>
          </button>
          ${canDelete ? `<button class="chat-delete-btn" data-id="${msg.id}" title="Delete">🗑</button>` : ''}
        </span>
      </div>
      <div class="chat-message-content">${formatUserText(msg.content)}</div>
    </div>`;
}

function wireMessageButtons() {
  // Delete buttons
  $$('.chat-delete-btn').forEach(btn => {
    on(btn, 'click', async () => {
      if (!confirm('Delete this message?')) return;
      await client.from('messages').delete().eq('id', btn.dataset.id);
    });
  });

  // Reply buttons
  $$('.chat-reply-btn').forEach(btn => {
    on(btn, 'click', () => {
      const msgEl = btn.closest('.chat-msg');
      const contentEl = msgEl.querySelector('.chat-message-content');
      replyingTo = {
        id: btn.dataset.id,
        username: btn.dataset.username,
        content: contentEl?.textContent || ''
      };
      renderReplyBar();
      const input = $('#chatInput');
      if (input) input.focus();
    });
  });
}

function renderReplyBar() {
  const bar = $('#chatReplyBar');
  if (!bar) return;
  
  if (!replyingTo) {
    bar.innerHTML = '';
    removeClass(bar, 'open');
    return;
  }
  
  addClass(bar, 'open');
  bar.innerHTML = `
    <div class="chat-reply-preview">↩ Replying to <b>${escapeHtml(replyingTo.username)}</b>: ${escapeHtml(replyingTo.content.slice(0, 50))}</div>
    <button class="chat-reply-cancel" id="chatReplyCancel" aria-label="Cancel reply">✕</button>
  `;
  
  on($('#chatReplyCancel'), 'click', () => {
    replyingTo = null;
    renderReplyBar();
  });
}

async function renderInputRow() {
  const row = $('#chatInputRow');
  if (!row) return;
  
  const session = (await client.auth.getSession()).data.session;
  
  if (!session) {
    row.innerHTML = `
      <button class="btn btn-primary chat-login-btn" style="width:100%">Sign in to join the conversation</button>
    `;
    on(row.querySelector('.chat-login-btn'), 'click', () => {
      if (window.MKRZAuth) window.MKRZAuth.openLogin();
    });
    return;
  }
  
  row.innerHTML = `
    <input type="text" id="chatInput" class="chat-input" placeholder="Write a message..." maxlength="500">
    <button class="chat-send" id="chatSend" aria-label="Send">
      <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" width="20" height="20">
        <line x1="22" y1="2" x2="11" y2="13"/>
        <polygon points="22 2 15 22 11 13 2 9 22 2"/>
      </svg>
    </button>
  `;
  
  const input = $('#chatInput');
  const sendBtn = $('#chatSend');
  
  on(sendBtn, 'click', sendMessage);
  on(input, 'keydown', (e) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });
}

async function sendMessage() {
  const input = $('#chatInput');
  const content = input.value.trim();
  if (!content) return;
  
  const { data } = await client.auth.getSession();
  const session = data.session;
  if (!session) return;
  const { data: profile } = await client.from('profiles').select('username').eq('id', session.user.id).maybeSingle();
  const username = profile?.username || session.user.email;
  
  const sendButton = $('#chatSend');
  if (sendButton) sendButton.disabled = true;
  const payload = { user_id: session.user.id, username, content };
  if (replyingTo) {
    payload.reply_to_id = replyingTo.id;
    payload.reply_to_username = replyingTo.username;
    payload.reply_to_content = replyingTo.content;
  }
  
  try {
    const { error } = await client.from('messages').insert(payload);
    if (error) throw error;
    input.value = '';
    replyingTo = null;
    renderReplyBar();
  } catch (error) {
    showToast('Error', 'Unable to send message: ' + error.message, 'error');
  } finally {
    if (sendButton) sendButton.disabled = false;
    input.focus();
  }
}

function subscribeToMessages(body) {
  if (messagesChannel) client.removeChannel(messagesChannel);
  
  messagesChannel = client
    .channel('public:messages')
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, (payload) => {
      const empty = body.querySelector('.chat-empty');
      if (empty) empty.remove();
      
      body.insertAdjacentHTML('beforeend', createMessageMarkup(payload.new));
      body.scrollTop = body.scrollHeight;
      wireMessageButtons();
    })
    .on('postgres_changes', { event: 'DELETE', schema: 'public', table: 'messages' }, (payload) => {
      const el = document.querySelector(`.chat-msg[data-id="${payload.old.id}"]`);
      if (el) el.remove();
    })
    .subscribe((status) => {
      if (status === 'CHANNEL_ERROR' || status === 'TIMED_OUT' || status === 'CLOSED') {
        messagesChannel = null;
      }
    });
}

// Rebuild chat UI and realtime authorization whenever the real auth state changes.
onAuthChange(({ session, ready }) => {
  if (!ready) return;
  const nextUserId = session?.user?.id || null;
  if (nextUserId === currentUserId) return;
  currentUserId = nextUserId;
  if (messagesChannel) {
    client.removeChannel(messagesChannel);
    messagesChannel = null;
  }
  if (panelOpen) openChat();
  else renderInputRow();
});

export default { initChat };