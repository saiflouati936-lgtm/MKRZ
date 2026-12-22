/**
 * Reactions Component
 * Handles emoji reactions on media files
 */

import { createEl, on, $, delegate } from '../utils/dom.js';
import { escapeHtml, showToast } from '../utils/helpers.js';
import { getSupabaseClient } from '../services/supabase.js';

const client = getSupabaseClient();

const EMOJIS = ['❤️', '😂', '🔥', '👍', '😮'];

let reactionCache = {};

export const MKRZReactions = {
  EMOJIS,
  
  /**
   * Fetch reactions for multiple files
   */
  async fetchFor(fileNames) {
    if (!fileNames || fileNames.length === 0) return {};
    
    const { data } = await client
      .from('reactions')
      .select('file_name, emoji, user_id')
      .in('file_name', fileNames);
    
    const session = (await client.auth.getSession()).data.session;
    const myId = session?.user?.id;
    
    const out = {};
    for (const row of (data || [])) {
      out[row.file_name] = out[row.file_name] || { counts: {}, mine: null };
      out[row.file_name].counts[row.emoji] = (out[row.file_name].counts[row.emoji] || 0) + 1;
      if (row.user_id === myId) out[row.file_name].mine = row.emoji;
    }
    
    reactionCache = out;
    return out;
  },

  /**
   * Toggle reaction on a file
   */
  async toggle(fileName, emoji, wasMine) {
    const session = (await client.auth.getSession()).data.session;
    if (!session) {
      showToast('Sign-in required', 'Please sign in to react', 'warning');
      if (window.MKRZAuth) window.MKRZAuth.openLogin();
      return false;
    }
    
    const uid = session.user.id;
    
    try {
      if (wasMine) {
        await client.from('reactions').delete().eq('file_name', fileName).eq('user_id', uid);
      } else {
        await client.from('reactions').upsert({ file_name: fileName, user_id: uid, emoji });
      }
      
      // Update cache
      if (!reactionCache[fileName]) reactionCache[fileName] = { counts: {}, mine: null };
      if (wasMine) {
        reactionCache[fileName].counts[emoji] = Math.max(0, (reactionCache[fileName].counts[emoji] || 1) - 1);
        if (reactionCache[fileName].mine === emoji) reactionCache[fileName].mine = null;
      } else {
        reactionCache[fileName].counts[emoji] = (reactionCache[fileName].counts[emoji] || 0) + 1;
        reactionCache[fileName].mine = emoji;
      }
      
      return true;
    } catch (err) {
      console.error('Reaction toggle error:', err);
      showToast('Error', 'Reaction failed. Please try again.', 'error');
      return false;
    }
  },

  /**
   * Render reaction bar for a file
   */
  render(fileName, info, size = 'sm') {
    info = info || { counts: {}, mine: null };
    const isLarge = size === 'lg';
    
    const wrap = createEl('div', { class: `reaction-bar${isLarge ? ' lg' : ''}` });
    
    EMOJIS.forEach(emoji => {
      const count = info.counts[emoji] || 0;
      const mine = info.mine === emoji;
      
      const btn = createEl('button', {
        type: 'button',
        class: `reaction-chip${mine ? ' active' : ''}${isLarge ? ' large' : ''}`,
        'data-file': fileName,
        'data-emoji': emoji
      }, [
        emoji,
        count > 0 ? createEl('span', { class: 'reaction-chip-count' }, count) : null
      ]);
      
      on(btn, 'click', async (e) => {
        e.stopPropagation();
        const ok = await this.toggle(fileName, emoji, mine);
        if (!ok) return;
        
        const fresh = await this.fetchFor([fileName]);
        const newWrap = this.render(fileName, fresh[fileName], size);
        wrap.replaceWith(newWrap);
      });
      
      wrap.appendChild(btn);
    });
    
    return wrap;
  }
};

// Global access
if (typeof window !== 'undefined') {
  window.MKRZReactions = MKRZReactions;
}

export default MKRZReactions;