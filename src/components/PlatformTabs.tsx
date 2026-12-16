'use client';

import { LayoutGrid, List } from 'lucide-react';
import type { ArchetypeFilter } from '@/lib/search';

interface PlatformTabsProps {
  activePlatform: string;
  activeArchetype: ArchetypeFilter;
  viewMode: 'wall' | 'list';
  platforms: Array<{ platform: string; count: number }>;
  totalCount: number;
  onSelectPlatform: (platform: string) => void;
  onSelectArchetype: (archetype: ArchetypeFilter) => void;
  onChangeViewMode: (mode: 'wall' | 'list') => void;
}

const PLATFORM_LABELS: Record<string, string> = {
  instagram: 'Instagram',
  threads: 'Threads',
  x: 'X (Twitter)',
  youtube: 'YouTube',
  web: '網頁／Blog',
  github: 'GitHub',
};

/* 4.4 內容原型篩選列 (4 枚文具型態篩選膠囊) */
const STATIONERY_ARCHETYPE_CHIPS: Array<{
  value: ArchetypeFilter;
  label: string;
  matches: (current: ArchetypeFilter) => boolean;
}> = [
  {
    value: 'all',
    label: '全部文具型態',
    matches: (cur) => cur === 'all',
  },
  {
    value: 'visual',
    label: '📷 拍立得相紙 (Visual)',
    matches: (cur) => cur === 'visual',
  },
  {
    value: 'microblog',
    label: '🗂️ 目錄索引卡 (Microblog)',
    matches: (cur) => cur === 'microblog',
  },
  {
    value: 'bookmark',
    label: '🔖 牛皮紙書籤 (Article/Video)',
    matches: (cur) =>
      cur === 'bookmark' ||
      cur === 'article' ||
      cur === 'video' ||
      cur === 'repo',
  },
];

export function PlatformTabs({
  activePlatform,
  activeArchetype,
  viewMode,
  platforms,
  totalCount,
  onSelectPlatform,
  onSelectArchetype,
  onChangeViewMode,
}: PlatformTabsProps) {
  const countMap = new Map(platforms.map((p) => [p.platform, p.count]));
  const orderedKeys = Array.from(
    new Set(['instagram', 'threads', ...platforms.map((p) => p.platform)])
  );

  return (
    <div className="space-y-3 border-y border-[#8F7E72]/25 py-3.5">
      {/* 第一列：4 枚文具型態篩選膠囊 + 右側檢視切換 */}
      <div className="flex flex-wrap items-center justify-between gap-2.5">
        <div
          role="group"
          aria-label="文具型態篩選"
          className="flex flex-wrap items-center gap-2"
        >
          {STATIONERY_ARCHETYPE_CHIPS.map((chip) => {
            const isActive = chip.matches(activeArchetype);
            return (
              <button
                key={chip.value}
                type="button"
                aria-pressed={isActive}
                onClick={() => onSelectArchetype(chip.value)}
                className={`cursor-pointer rounded-full border px-3.5 py-1.5 text-xs font-medium transition ${
                  isActive
                    ? 'border-[#2C221E] bg-[#2C221E] text-[#FAF6EE] shadow-xs'
                    : 'border-[#8F7E72]/38 bg-[#FAF6EE]/90 text-[#2C221E] hover:border-[#2C221E]/75 hover:bg-[#F2E8D7]/60'
                }`}
              >
                {chip.label}
              </button>
            );
          })}
        </div>

        {/* 文具卡片牆 / 清冊模式切換 */}
        <div className="inline-flex rounded-full border border-[#8F7E72]/35 bg-[#F2E8D7]/80 p-0.5">
          <button
            type="button"
            onClick={() => onChangeViewMode('wall')}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
              viewMode === 'wall'
                ? 'bg-[#2C221E] text-[#FAF6EE]'
                : 'text-[#68584D] hover:text-[#2C221E]'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            文具桌卡
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('list')}
            className={`inline-flex items-center gap-1 rounded-full px-3 py-1 text-xs font-medium transition ${
              viewMode === 'list'
                ? 'bg-[#2C221E] text-[#FAF6EE]'
                : 'text-[#68584D] hover:text-[#2C221E]'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            書目清冊
          </button>
        </div>
      </div>

      {/* 第二列：來源平台篩選列 */}
      <div className="flex flex-wrap items-center gap-1.5">
        <span className="font-mono-code mr-1 text-[11px] text-[#8F7E72]">
          SOURCE /
        </span>
        <button
          type="button"
          onClick={() => onSelectPlatform('all')}
          className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${
            activePlatform === 'all'
              ? 'border-[#B84A39] bg-[#B84A39]/12 text-[#B84A39]'
              : 'border-transparent text-[#68584D] hover:border-[#8F7E72]/35 hover:text-[#2C221E]'
          }`}
        >
          全部來源
          <span className="font-mono-code ml-1 text-[11px] opacity-75">
            {totalCount}
          </span>
        </button>

        {orderedKeys.map((key) => {
          const count = countMap.get(key) ?? 0;
          const isActive = activePlatform === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => onSelectPlatform(key)}
              className={`rounded-full border px-2.5 py-0.5 text-xs font-medium transition ${
                isActive
                  ? 'border-[#B84A39] bg-[#B84A39]/12 text-[#B84A39]'
                  : 'border-transparent text-[#68584D] hover:border-[#8F7E72]/35 hover:text-[#2C221E]'
              }`}
            >
              {PLATFORM_LABELS[key] ?? key}
              <span className="font-mono-code ml-1 text-[11px] opacity-75">
                {count}
              </span>
            </button>
          );
        })}
      </div>
    </div>
  );
}
