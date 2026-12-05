'use client';

import { ArrowUpRight, Car, PieChart, Repeat, Wallet, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { useEffect, type CSSProperties } from 'react';
import { ThemeToggle } from '../components/ThemeToggle';
import { useTheme } from '../hooks/useTheme';
import { HOME_MODULES, legacyHashTarget, type HomeModule, type ModuleIconName } from './modules';
import { tileTint } from './tints';

const ICONS: Record<ModuleIconName, LucideIcon> = {
  Wallet,
  Car,
  Repeat,
  PieChart,
};

/** Tile shape. Light: 1px card edge. Dark: the glow token already carries an inner ring, so no border. */
const TILE_BASE = 'flex h-full min-h-[148px] min-w-0 flex-col justify-between rounded-3xl border border-card-border p-4 dark:border-transparent';
/** Live tiles lift and press. Hover lift shadow only in light, so it never replaces the dark glow. */
const TILE_LIVE = 'transition-[transform,box-shadow] duration-150 ease-out-soft hover:-translate-y-0.5 [:root:not(.dark)_&]:hover:shadow-lift active:scale-[0.98]';

/** Icon, arrow/pill, then title and subtitle. Shared by the link and the coming-soon div. */
function TileContent({ module, live }: { module: HomeModule; live: boolean }) {
  const Icon = ICONS[module.icon];
  const tint = tileTint(module.id);
  return (
    <>
      <div className="flex items-start justify-between">
        <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-surface shadow-card">
          <Icon size={22} strokeWidth={1.75} aria-hidden className={tint.icon} />
        </span>
        {live ? (
          <ArrowUpRight size={16} strokeWidth={1.75} aria-hidden className="text-slate-500" />
        ) : (
          <span className="rounded-full bg-home-tile px-2 py-0.5 text-[11px] font-semibold leading-4 text-home-sub">Soon</span>
        )}
      </div>
      <div className="min-w-0">
        <span className="block truncate text-[16px] font-semibold leading-tight text-home-title">{module.title}</span>
        <span className="mt-1 block line-clamp-2 text-[13px] text-slate-500">{module.subtitle}</span>
      </div>
    </>
  );
}

/** One grid cell. The outer wrapper fades in on load; the inner tile handles interaction. */
function ModuleTile({ module, index }: { module: HomeModule; index: number }) {
  const tint = tileTint(module.id);
  const style = { '--i': index } as CSSProperties;

  if (module.status === 'soon' || !module.href) {
    return (
      <div style={style} className="anim-fade-up min-w-0">
        <div className={`${TILE_BASE} ${tint.fill} opacity-[0.45]`}>
          <TileContent module={module} live={false} />
        </div>
      </div>
    );
  }
  return (
    <div style={style} className="anim-fade-up min-w-0">
      <Link href={module.href} className={`${TILE_BASE} ${tint.fill} ${tint.glow} ${TILE_LIVE}`}>
        <TileContent module={module} live />
      </Link>
    </div>
  );
}

/** Module picker: the app's front door. Each active module is its own route. */
export function Home() {
  const router = useRouter();
  const theme = useTheme();

  // Old single-page links (#car, #breakdown, ...) forward to the matching route.
  useEffect(() => {
    const target = legacyHashTarget(window.location.hash);
    if (target) router.replace(target);
  }, [router]);

  // Date is local to the viewer; suppressHydrationWarning covers the server/client text difference.
  const dateLine = new Date().toLocaleDateString('en-SG', { weekday: 'long', day: 'numeric', month: 'long' });

  return (
    <div className="app-bg min-h-screen bg-home-page text-home-title">
      <header className="mx-auto flex max-w-xl items-start justify-between gap-2 px-4">
        <div className="min-w-0 pt-6 pb-1">
          <p suppressHydrationWarning className="text-[13px] font-medium text-home-sub">
            {dateLine}
          </p>
          <h1 className="truncate text-[28px] font-bold tracking-tight text-home-title">Finance</h1>
        </div>
        <div className="pt-6">
          <ThemeToggle pref={theme.pref} onCycle={theme.cyclePref} />
        </div>
      </header>
      <main className="mx-auto max-w-xl px-4 pb-10">
        <h2 className="mt-6 mb-3 text-[12px] font-semibold uppercase tracking-wider text-slate-500">Your modules</h2>
        <div className="grid grid-cols-2 gap-3">
          {HOME_MODULES.map((m, i) => (
            <ModuleTile key={m.id} module={m} index={i} />
          ))}
        </div>
      </main>
    </div>
  );
}
