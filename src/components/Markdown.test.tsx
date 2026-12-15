import { render } from '@solidjs/testing-library';
import { flush } from 'solid-js';
import { describe, expect, test } from 'vitest';

import { Markdown } from './Markdown';

function html(text: string) {
  const { container } = render(() => <Markdown text={text} />);
  flush();
  return container.querySelector('.prose-toralane')!;
}

describe('<Markdown />', () => {
  test('renders Markdown', () => {
    const el = html('## Goal\n\nShip **it**\n\n- one\n- two');
    expect(el.querySelector('h2')).toHaveTextContent('Goal');
    expect(el.querySelector('strong')).toHaveTextContent('it');
    expect(el.querySelectorAll('li')).toHaveLength(2);
  });

  test('strips scripts, event handlers and javascript: links from user content', () => {
    const el = html('<script>alert(1)</script><b onclick="alert(2)">bold</b> [x](javascript:alert) <a href="javascript:alert(3)">y</a>');
    expect(el.querySelector('script')).toBeNull();
    expect(el.querySelector('[onclick]')).toBeNull();
    for (const a of el.querySelectorAll('a')) expect(a.getAttribute('href') ?? '').not.toMatch(/^\s*javascript:/i);
    expect(el.querySelector('b')).toHaveTextContent('bold');
  });

  test('does not load remote images', () => {
    const el = html('![tracker](https://evil.example/pixel.png) <img src="https://evil.example/2.png">');
    expect(el.querySelector('img')).toBeNull();
  });

  test('links open in a new tab without access to the opener', () => {
    const a = html('[docs](https://example.com)').querySelector('a')!;
    expect(a).toHaveAttribute('href', 'https://example.com');
    expect(a).toHaveAttribute('target', '_blank');
    expect(a.getAttribute('rel')).toContain('noopener');
  });
});
