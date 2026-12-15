// Renders user-written Markdown. The HTML is sanitised and only ever set on
// the client: the server sends the raw text, which also works without JS.
import DOMPurify from 'dompurify';
import { marked } from 'marked';
import { createEffect } from 'solid-js';

let configured = false;
function sanitise(html: string): string {
  if (!configured) {
    configured = true;
    // Links in user content open in a new tab and never get a handle on this page.
    DOMPurify.addHook('afterSanitizeAttributes', (node) => {
      if (node.tagName === 'A') {
        node.setAttribute('target', '_blank');
        node.setAttribute('rel', 'noopener noreferrer nofollow');
      }
    });
  }
  // No remote images until attachments exist (P3): an <img> would let task
  // text make every reader's browser call an arbitrary server.
  return DOMPurify.sanitize(html, { FORBID_TAGS: ['img', 'picture', 'video', 'audio', 'iframe', 'form', 'input', 'style'] });
}

export function Markdown(props: { text: string; class?: string }) {
  let el!: HTMLDivElement;
  createEffect(
    () => props.text,
    (text) => {
      el.innerHTML = sanitise(marked.parse(text, { async: false, breaks: true }));
      el.classList.remove('whitespace-pre-wrap');
    },
  );
  return (
    <div ref={el} class={['prose-toralane text-sm break-words whitespace-pre-wrap', props.class]}>
      {props.text}
    </div>
  );
}
