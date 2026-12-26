'use client';

import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import type { Tab } from '../../hooks/useTab';

export interface BarItem {
  id: Tab;
  label: string;
  icon: LucideIcon;
}

/**
 * Mobile / tablet fixed tab bar for Pay mode (v6 spec section 3). Plain CSS: the `.tabbar` capsule
 * (blur 24px, z 40) lives in glass-pay.css. Same items, labels, icons and hashes as before; each
 * tab is a Link to /pay#id, so navigation stays client-side. The selected tab is `active` (from
 * navModel), set as aria-current="page". `onSelect` drives the tab state.
 */
export function BottomBar({ items, active, onSelect }: {
  items: BarItem[];
  active: Tab | null;
  onSelect: (id: Tab) => void;
}) {
  return (
    <nav
      aria-label="Pay quick nav"
      className="tabbar lg:hidden"
      style={{ gridTemplateColumns: `repeat(${items.length}, minmax(0, 1fr))` } as CSSProperties}
    >
      {items.map((t) => {
        const Icon = t.icon;
        const current = t.id === active;
        return (
          <Link
            key={t.id}
            href={`/pay#${t.id}`}
            aria-current={current ? 'page' : undefined}
            className="tabbar-item"
            onClick={() => onSelect(t.id)}
          >
            <Icon strokeWidth={1.5} aria-hidden size={20} />
            <span>{t.label}</span>
          </Link>
        );
      })}
    </nav>
  );
}
