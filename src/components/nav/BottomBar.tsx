'use client';

import { TabBar, type TabBarItem } from 'glisse';
import type { LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { Tab } from '../../hooks/useTab';

export interface BarItem {
  id: Tab;
  label: string;
  icon: LucideIcon;
}

/**
 * Mobile / tablet floating tab bar for Pay mode, drawn with Glisse's liquid-glass TabBar.
 * Same four tabs, labels and icons as before. The selected tab is `active` (from navModel),
 * not the pathname. Each tab is a link to its hash (/pay#id), so navigation stays client-side;
 * `onSelect` drives the tab state.
 */
export function BottomBar({ items, active, onSelect }: {
  items: BarItem[];
  active: Tab | null;
  onSelect: (id: Tab) => void;
}) {
  const tabs: TabBarItem[] = items.map((t) => {
    const Icon = t.icon;
    return {
      value: t.id,
      label: t.label,
      icon: <Icon strokeWidth={1.5} aria-hidden />,
      href: `/pay#${t.id}`,
    };
  });

  return (
    <nav
      aria-label="Pay quick nav"
      className="fixed inset-x-[14px] bottom-[calc(env(safe-area-inset-bottom)+8px)] z-30 lg:hidden"
    >
      <TabBar items={tabs} value={active} onValueChange={(v) => onSelect(v as Tab)} link={Link} />
    </nav>
  );
}
