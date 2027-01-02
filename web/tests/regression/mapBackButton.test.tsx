import { fireEvent, render, screen } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import { MESSAGES } from '../../src/ui/locales.ts';
import { MapBackButton } from '../../src/ui/resort/view/MapControls.tsx';

it('shows only an arrow but still tells screen readers what it does', () => {
  const onBack = vi.fn();
  const m = MESSAGES['zh-TW'].resort3d;
  render(<MapBackButton m={m} onBack={onBack} />);

  const button = screen.getByRole('button', { name: m.dock.back });
  expect(button.textContent).toBe('');
  fireEvent.click(button);
  expect(onBack).toHaveBeenCalledOnce();
});
