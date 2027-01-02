import { existsSync, readdirSync, readFileSync } from 'node:fs';
import { fireEvent, render, screen } from '@testing-library/react';
import { afterAll, beforeAll, describe, expect, it, vi } from 'vitest';
import { ensureSkiResortBridge } from '../../src/core/androidBridge.ts';
import { HelpButton } from '../../src/ui/help/HelpCard.tsx';
import { I18nProvider } from '../../src/ui/i18n.tsx';
import { MESSAGES } from '../../src/ui/locales.ts';

const LOCALES = ['zh-TW', 'ja', 'en', 'fr'] as const;
const file = JSON.parse(readFileSync('public/help/cards.json', 'utf8'));

describe('help card texts', () => {
  it.each(Object.keys(file.cards))('%s is complete in every language', (id) => {
    const card = file.cards[id];
    const sizes = LOCALES.map((locale) => {
      const text = card[locale];
      expect(text.title && text.what).toBeTruthy();
      for (const line of [...text.how, ...text.know]) expect(line.trim()).not.toBe('');
      return `${text.how.length}/${text.know.length}`;
    });
    expect(new Set(sizes).size).toBe(1);
    if (card.art) {
      for (const mode of ['light', 'dark']) {
        expect(existsSync(`public/help/${card.art}-${mode}.webp`)).toBe(true);
      }
    }
  });

  it('ships no picture that no card uses', () => {
    const used = Object.values(file.cards).map((card) => (card as { art?: string }).art);
    for (const name of readdirSync('public/help').filter((n) => n.endsWith('.webp'))) {
      expect(used).toContain(name.replace(/-(light|dark)\.webp$/, ''));
    }
  });
});

describe('help button', () => {
  beforeAll(() => {
    vi.stubGlobal('fetch', async () => ({ ok: true, json: async () => file }));
  });
  afterAll(() => {
    vi.unstubAllGlobals();
  });

  const show = (more?: string[], onPointerDown = () => {}) =>
    render(
      <I18nProvider locale="zh-TW" messages={MESSAGES['zh-TW']}>
        <div onPointerDown={onPointerDown}>
          <HelpButton topic="map" more={more} />
        </div>
      </I18nProvider>,
    );

  it('opens the card, and Back closes the card before anything else', async () => {
    show();
    const button = await screen.findByRole('button', { name: '說明：3D 雪場地圖' });
    fireEvent.click(button);
    expect(screen.getByRole('dialog', { name: '3D 雪場地圖' })).toBeVisible();
    expect(ensureSkiResortBridge().handleBack()).toBe(true);
    expect(await screen.findByRole('button')).toHaveFocus();
    expect(screen.queryByRole('dialog')).toBeNull();
    expect(ensureSkiResortBridge().handleBack()).toBe(false);
  });

  it('leads from the map card to the other cards', async () => {
    show(['last-lift']);
    fireEvent.click(await screen.findByRole('button'));
    fireEvent.click(screen.getByRole('button', { name: '末班纜車' }));
    expect(screen.getByRole('dialog', { name: '末班纜車' })).toBeVisible();
  });

  it('does not start a drag of the drawer behind the card', async () => {
    const drag = vi.fn();
    show(undefined, drag);
    fireEvent.click(await screen.findByRole('button'));
    fireEvent.pointerDown(screen.getByRole('dialog'));
    expect(drag).not.toHaveBeenCalled();
  });
});
