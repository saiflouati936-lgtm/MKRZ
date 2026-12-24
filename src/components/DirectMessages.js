import { getSupabaseClient } from '../services/supabase.js';
import { escapeHtml, showToast } from '../utils/helpers.js';
import { onAuthChange } from '../services/auth.js';

const client = getSupabaseClient();
let activeChannel = null;
let lastInitializedUserId;
let authListenerRegistered = false;

async function getAuthState() {
  const { data: { session } } = await client.auth.getSession();
  return { session };
}

export async function initDirectMessages() {
  if (!authListenerRegistered) {
    authListenerRegistered = true;
    onAuthChange(({ session, ready }) => {
      if (!ready) return;
      const nextUserId = session?.user?.id || null;
      if (lastInitializedUserId === undefined) {
        lastInitializedUserId = nextUserId;
        return;
      }
      if (nextUserId !== lastInitializedUserId) {
        lastInitializedUserId = nextUserId;
        if (document.getElementById('mkrzDirectMessages')) initDirectMessages();
      }
    });
  }
  const root = document.getElementById('mkrzDirectMessages');
  if (!root) return;
  const { data: { session } } = await client.auth.getSession();
  lastInitializedUserId = session?.user?.id || null;
  if (activeChannel) {
    await client.removeChannel(activeChannel);
    activeChannel = null;
  }
  delete root.dataset.conversationId;
  root.innerHTML = `
    <section class="mkrz-dm">
      <div class="mkrz-dm-head"><div><h2>Private messages</h2><p>Chat privately with another crew member.</p></div></div>
      <div class="mkrz-dm-layout">
        <aside class="mkrz-dm-people"><label for="dmPeople">Start a conversation</label><select id="dmPeople"><option value="">Choose a crew member…</option></select><button id="dmStart" type="button">Open chat</button><div id="dmList"></div></aside>
        <div class="mkrz-dm-chat"><div id="dmChatTitle">Choose a conversation</div><div id="dmMessages" aria-live="polite"></div><form id="dmForm"><input id="dmText" maxlength="4000" placeholder="Write a private message…" autocomplete="off" disabled><button type="submit" disabled>Send</button></form></div>
      </div>
    </section>`;
  if (!session) {
    root.querySelector('.mkrz-dm-chat').innerHTML = '<p>Sign in to use private messages.</p>';
    return;
  }
  const people = root.querySelector('#dmPeople');
  const { data: profiles, error } = await client.from('profiles').select('id,username').neq('id', session.user.id).order('username');
  if (error) { showToast('Messages', error.message, 'error'); return; }
  for (const p of profiles || []) {
    const option = document.createElement('option');
    option.value = p.id;
    option.textContent = p.username || 'MKRZ member';
    people.appendChild(option);
  }
  root.querySelector('#dmStart').addEventListener('click', async () => {
    if (!people.value) return;
    const { data, error: rpcError } = await client.rpc('create_direct_conversation', { other_user_id: people.value });
    if (rpcError) { showToast('Messages', rpcError.message, 'error'); return; }
    await openConversation(data, profiles.find(p => p.id === people.value)?.username || 'Crew member');
    await loadConversationList();
  });
  root.querySelector('#dmForm').addEventListener('submit', async e => {
    e.preventDefault();
    const input = root.querySelector('#dmText');
    const body = input.value.trim();
    const conversationId = root.dataset.conversationId;
    if (!body || !conversationId) return;
    const sendButton = root.querySelector('#dmForm button');
    sendButton.disabled = true;
    try {
      const { error: sendError } = await client.from('direct_messages').insert({ conversation_id: conversationId, sender_id: session.user.id, body });
      if (sendError) throw sendError;
      input.value = '';
      await loadMessages(conversationId, session.user.id);
    } catch (error) {
      showToast('Messages', error.message || 'Message could not be sent.', 'error');
    } finally {
      sendButton.disabled = false;
      input.focus();
    }
  });
  await loadConversationList();
}

async function loadConversationList() {
  const root = document.getElementById('mkrzDirectMessages');
  const { session } = await getAuthState();
  if (!root || !session) return;
  const { data: memberships, error } = await client.from('conversation_members').select('conversation_id').eq('user_id', session.user.id);
  if (error) return;
  const ids = [...new Set((memberships || []).map(x => x.conversation_id))];
  const list = root.querySelector('#dmList');
  list.innerHTML = '';
  if (!ids.length) { list.textContent = 'No private conversations yet.'; return; }
  const { data: members } = await client.from('conversation_members').select('conversation_id,user_id').in('conversation_id', ids);
  const otherIds = [...new Set((members || []).filter(x => x.user_id !== session.user.id).map(x => x.user_id))];
  const { data: profiles } = otherIds.length ? await client.from('profiles').select('id,username').in('id', otherIds) : { data: [] };
  for (const id of ids) {
    const otherId = (members || []).find(x => x.conversation_id === id && x.user_id !== session.user.id)?.user_id;
    const name = profiles?.find(p => p.id === otherId)?.username || 'Crew member';
    const button = document.createElement('button');
    button.type = 'button'; button.className = 'mkrz-dm-thread'; button.textContent = name;
    button.addEventListener('click', () => openConversation(id, name));
    list.appendChild(button);
  }
}

async function openConversation(id, name) {
  const root = document.getElementById('mkrzDirectMessages');
  const { session } = await getAuthState();
  if (!root || !session) return;
  if (activeChannel) { await client.removeChannel(activeChannel); activeChannel = null; }
  root.dataset.conversationId = id;
  root.querySelector('#dmChatTitle').textContent = name;
  const input = root.querySelector('#dmText');
  const send = root.querySelector('#dmForm button');
  input.disabled = false; send.disabled = false;
  await loadMessages(id, session.user.id);
  activeChannel = client.channel('mkrz-dm-' + id)
    .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'direct_messages', filter: 'conversation_id=eq.' + id }, () => loadMessages(id, session.user.id))
    .subscribe();
}

async function loadMessages(id, currentUserId) {
  const root = document.getElementById('mkrzDirectMessages');
  if (!root || root.dataset.conversationId !== id) return;
  const { data, error } = await client.from('direct_messages').select('id,sender_id,body,created_at').eq('conversation_id', id).order('created_at', { ascending: true }).limit(200);
  if (error) { showToast('Messages', error.message, 'error'); return; }
  const box = root.querySelector('#dmMessages');
  box.innerHTML = '';
  for (const msg of data || []) {
    const item = document.createElement('div');
    item.className = 'mkrz-dm-message' + (msg.sender_id === currentUserId ? ' mine' : '');
    item.innerHTML = `<p>${escapeHtml(msg.body)}</p><time>${new Date(msg.created_at).toLocaleString()}</time>`;
    box.appendChild(item);
  }
  box.scrollTop = box.scrollHeight;
}
