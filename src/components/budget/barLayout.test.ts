import { describe, expect, it } from 'vitest';
import {
  ASSIGN_BAR_DESKTOP_PAD_PX,
  ASSIGN_BAR_HEIGHT_PX,
  ASSIGN_BAR_POSITION,
  BAR_CLEARANCE_PX,
  BUDGET_SCROLL_PAD,
  TOAST_GAP_PX,
  UNDO_LIFTED_POSITION,
} from './barLayout';

const REM = 16;

/** Pixel value of the first `Xrem` in a class string (the mobile offset). */
function mobileRem(cls: string): number {
  const m = cls.match(/bottom-\[calc\(([\d.]+)rem/);
  if (!m) throw new Error(`no mobile rem in ${cls}`);
  return Number(m[1]) * REM;
}

function desktopPx(cls: string): number {
  const m = cls.match(/lg:bottom-\[(?:([\d.]+)rem|([\d.]+)px)\]/);
  if (m) return m[1] ? Number(m[1]) * REM : Number(m[2]);
  if (cls.includes('lg:bottom-6')) return 6 * 4;
  throw new Error(`no desktop offset in ${cls}`);
}

describe('assign bar and lifted undo toast', () => {
  it('lifted toast bottom is the bar visible top plus the gap, on mobile', () => {
    const barVisibleBottom = mobileRem(ASSIGN_BAR_POSITION);
    expect(mobileRem(UNDO_LIFTED_POSITION)).toBe(barVisibleBottom + ASSIGN_BAR_HEIGHT_PX + TOAST_GAP_PX);
  });

  it('lifted toast bottom is the bar visible top plus the gap, on desktop', () => {
    const barVisibleBottom = ASSIGN_BAR_DESKTOP_PAD_PX;
    expect(desktopPx(UNDO_LIFTED_POSITION)).toBe(barVisibleBottom + ASSIGN_BAR_HEIGHT_PX + TOAST_GAP_PX);
  });

  it('scroll padding keeps the last row clear of the bar on mobile', () => {
    const barVisibleBottom = mobileRem(ASSIGN_BAR_POSITION);
    expect(mobileRem(BUDGET_SCROLL_PAD.split('pb-').join('bottom-'))).toBe(barVisibleBottom + ASSIGN_BAR_HEIGHT_PX + BAR_CLEARANCE_PX);
  });

  it('scroll padding keeps the last row clear of the bar on desktop', () => {
    const barVisibleBottom = ASSIGN_BAR_DESKTOP_PAD_PX;
    expect(desktopPx(BUDGET_SCROLL_PAD.split('pb-').join('bottom-'))).toBe(barVisibleBottom + ASSIGN_BAR_HEIGHT_PX + BAR_CLEARANCE_PX);
  });

  it('scroll padding is 208px mobile (13rem) and 152px desktop (9.5rem) at 80px clearance', () => {
    expect(BUDGET_SCROLL_PAD).toBe('pb-[calc(13rem+env(safe-area-inset-bottom))] lg:pb-[9.5rem]');
    expect(mobileRem(BUDGET_SCROLL_PAD.split('pb-').join('bottom-'))).toBe(208);
    expect(desktopPx(BUDGET_SCROLL_PAD.split('pb-').join('bottom-'))).toBe(152);
  });

  it('both cancel the parent space-y margin', () => {
    expect(ASSIGN_BAR_POSITION.split(' ')).toContain('mb-0');
    expect(UNDO_LIFTED_POSITION.split(' ')).toContain('mb-0');
  });
});
