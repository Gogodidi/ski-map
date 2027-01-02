// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { createTeammateAvatar } from '../../src/core/teammateAvatar.ts';

describe('createTeammateAvatar', () => {
  it('shows a JPEG photo', () => {
    const el = createTeammateAvatar('#e11d48', 'data:image/jpeg;base64,/9j/4AAQ');
    expect(el.tagName).toBe('IMG');
    expect((el as HTMLImageElement).src).toBe('data:image/jpeg;base64,/9j/4AAQ');
  });

  it('shows an emoji as text', () => {
    expect(createTeammateAvatar('#e11d48', '🦊').textContent).toBe('🦊');
  });

  it('falls back to a dot, and never loads anything else', () => {
    for (const bad of [undefined, '', 'data:image/svg+xml;base64,AAAA', 'https://example.com/a.jpg?loooooooong']) {
      const el = createTeammateAvatar('#e11d48', bad);
      expect([el.tagName, el.textContent]).toEqual(['SPAN', '']);
    }
  });
});
