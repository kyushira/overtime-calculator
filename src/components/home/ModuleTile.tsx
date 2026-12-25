import { ArrowUpRight, Car, PieChart, Repeat, Wallet, type LucideIcon } from 'lucide-react';
import Link from 'next/link';
import type { CSSProperties } from 'react';
import { tileTint } from '../../home/tints';
import { type HomeModule, type ModuleIconName } from '../../home/modules';

const ICONS: Record<ModuleIconName, LucideIcon> = {
  Wallet,
  Car,
  Repeat,
  PieChart,
};

/** Tile shape: radius, padding and rim come from glass-home.css (.home-tile). No border. */
const TILE_BASE = 'home-tile flex h-full min-h-[148px] min-w-0 flex-col justify-between';
/** Live tiles lift and press. Hover lift shadow only in light, so it never replaces the dark glow. */
const TILE_LIVE = 'transition-[transform,box-shadow] duration-150 ease-out-soft hover:-translate-y-0.5 [:root:not(.dark)_&]:hover:shadow-lift active:scale-[0.98]';

/** Icon, arrow/pill, then title and subtitle. Shared by the link and the coming-soon div. */
function TileContent({ module, live }: { module: HomeModule; live: boolean }) {
  const Icon = ICONS[module.icon];
  const tint = tileTint(module.id);
  return (
    <>
      <div className="flex items-start justify-between">
        <span className="glass-inset grid size-11 shrink-0 place-items-center">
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
export function ModuleTile({ module, index }: { module: HomeModule; index: number }) {
  const tint = tileTint(module.id);
  // Hue fill comes from the glass tint classes (translucent hue, own glow); tints.ts keeps the bg-tile names.
  const fill = tint.fill.replace('bg-tile-', 'glass-tint-');
  const style = { '--i': index } as CSSProperties;

  if (module.status === 'soon' || !module.href) {
    return (
      <div style={style} className="anim-fade-up min-w-0">
        <div className={`${TILE_BASE} ${fill} opacity-[0.45]`}>
          <TileContent module={module} live={false} />
        </div>
      </div>
    );
  }
  return (
    <div style={style} className="anim-fade-up min-w-0">
      <Link href={module.href} className={`${TILE_BASE} ${fill} ${TILE_LIVE}`}>
        <TileContent module={module} live />
      </Link>
    </div>
  );
}
