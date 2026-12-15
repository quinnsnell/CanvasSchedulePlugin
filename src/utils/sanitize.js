/**
 * sanitizeHtml — strip anything executable from note HTML before it is
 * rendered or put into the editor.
 *
 * Note HTML can come from places other than this browser: the published
 * schedule-planner.json in Canvas Files (anyone who can write course files
 * could edit it), a copied course, an imported template. The planner holds
 * the instructor's Canvas token in localStorage, so a single event handler
 * in a note (`<img onerror=…>`) would be enough to steal it. Every note is
 * passed through DOMPurify on its way into the DOM.
 */
import DOMPurify from 'dompurify';

const CONFIG = {
  // Notes are formatted text with links and images. Nothing interactive.
  FORBID_TAGS: ['style', 'form', 'input', 'button', 'textarea', 'select', 'option', 'iframe', 'object', 'embed', 'svg', 'math'],
  FORBID_ATTR: ['srcset', 'formaction'],
  ADD_ATTR: ['target'],
};

let hooked = false;
function ensureHook() {
  if (hooked || typeof DOMPurify.addHook !== 'function') return;
  // Links that open a new tab must not hand the planner's window to the target.
  DOMPurify.addHook('afterSanitizeAttributes', (node) => {
    if (node.tagName === 'A' && node.getAttribute('target')) {
      node.setAttribute('target', '_blank');
      node.setAttribute('rel', 'noopener noreferrer');
    }
  });
  hooked = true;
}

export function sanitizeHtml(html) {
  if (!html) return '';
  if (!DOMPurify.isSupported) return ''; // no DOM: show nothing rather than raw HTML
  ensureHook();
  return DOMPurify.sanitize(String(html), CONFIG);
}
