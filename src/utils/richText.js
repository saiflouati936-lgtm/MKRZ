import { escapeHtml } from './helpers.js';

/**
 * Safely formats plain text, inline code, and fenced code blocks.
 * HTML is escaped before any presentation markup is added.
 */
export function formatUserText(value) {
  const source = String(value ?? '');
  const blocks = [];
  let safe = escapeHtml(source);

  safe = safe.replace(/```([a-zA-Z0-9_+.-]*)\n?([\s\S]*?)```/g, (_match, language, code) => {
    const token = `@@MKRZ_CODE_BLOCK_${blocks.length}@@`;
    const className = language ? ` class="language-${escapeHtml(language)}"` : '';
    blocks.push(`<pre class="message-code"><code${className}>${code.replace(/^\n|\n$/g, '')}</code></pre>`);
    return token;
  });

  safe = safe.replace(/`([^`\n]+)`/g, '<code class="inline-code">$1</code>');
  safe = safe.replace(/\n/g, '<br>');

  return safe.replace(/@@MKRZ_CODE_BLOCK_(\d+)@@/g, (_match, index) => blocks[Number(index)] || '');
}

export default formatUserText;
