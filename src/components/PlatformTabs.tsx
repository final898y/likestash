'use client';

import {
  FileText,
  FolderGit2,
  Image as ImageIcon,
  LayoutGrid,
  List,
  MessageSquareText,
  PlaySquare,
  Sparkles,
} from 'lucide-react';
import type { ContentArchetype } from '@/db/schema';

interface PlatformTabsProps {
  activePlatform: string;
  activeArchetype: ContentArchetype | 'all';
  viewMode: 'wall' | 'list';
  platforms: Array<{ platform: string; count: number }>;
  totalCount: number;
  onSelectPlatform: (platform: string) => void;
  onSelectArchetype: (archetype: ContentArchetype | 'all') => void;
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

const ARCHETYPE_ITEMS: Array<{
  value: ContentArchetype | 'all';
  label: string;
  icon: typeof Sparkles;
}> = [
  { value: 'all', label: '全部形態', icon: Sparkles },
  { value: 'visual', label: '視覺圖影', icon: ImageIcon },
  { value: 'microblog', label: '微網誌／串文', icon: MessageSquareText },
  { value: 'article', label: '文章／書籤', icon: FileText },
  { value: 'video', label: '影音', icon: PlaySquare },
  { value: 'repo', label: '開源專案', icon: FolderGit2 },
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
  // 確保 MVP 核心雙平台即使尚無資料也固定顯示於切換列，並動態併入其他已入庫網站
  const countMap = new Map(platforms.map((p) => [p.platform, p.count]));
  const orderedKeys = Array.from(
    new Set(['instagram', 'threads', ...platforms.map((p) => p.platform)])
  );

  return (
    <div className="flex flex-col gap-3 border-b border-stone-200 pb-4 dark:border-stone-800">
      <div className="flex flex-wrap items-center justify-between gap-3">
        {/* 來源平台切換列 */}
        <div className="flex flex-wrap items-center gap-1.5">
          <button
            type="button"
            onClick={() => onSelectPlatform('all')}
            className={`rounded-xl px-3.5 py-1.5 text-sm font-medium transition ${
              activePlatform === 'all'
                ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                : 'bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-900 dark:text-stone-400 dark:hover:bg-stone-800'
            }`}
          >
            全部平台
            <span className="ml-1.5 text-xs opacity-75">{totalCount}</span>
          </button>

          {orderedKeys.map((key) => {
            const count = countMap.get(key) ?? 0;
            const isActive = activePlatform === key;
            return (
              <button
                key={key}
                type="button"
                onClick={() => onSelectPlatform(key)}
                className={`rounded-xl px-3.5 py-1.5 text-sm font-medium transition ${
                  isActive
                    ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-900 dark:text-stone-400 dark:hover:bg-stone-800'
                }`}
              >
                {PLATFORM_LABELS[key] ?? key}
                <span className="ml-1.5 text-xs opacity-75">{count}</span>
              </button>
            );
          })}
        </div>

        {/* 卡片牆 / 知識清單檢視切換 */}
        <div className="inline-flex rounded-xl border border-stone-200 bg-white p-1 dark:border-stone-800 dark:bg-stone-900">
          <button
            type="button"
            onClick={() => onChangeViewMode('list')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              viewMode === 'list'
                ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
            }`}
          >
            <List className="h-3.5 w-3.5" />
            清單模式
          </button>
          <button
            type="button"
            onClick={() => onChangeViewMode('wall')}
            className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
              viewMode === 'wall'
                ? 'bg-stone-900 text-white dark:bg-stone-100 dark:text-stone-900'
                : 'text-stone-600 hover:text-stone-900 dark:text-stone-400 dark:hover:text-stone-100'
            }`}
          >
            <LayoutGrid className="h-3.5 w-3.5" />
            卡片牆
          </button>
        </div>
      </div>

      {/* 內容原型（Content Archetype）篩選膠囊 */}
      <div className="flex flex-wrap items-center gap-1.5">
        {ARCHETYPE_ITEMS.map((arch) => {
          const Icon = arch.icon;
          const isActive = activeArchetype === arch.value;
          return (
            <button
              key={arch.value}
              type="button"
              onClick={() => onSelectArchetype(arch.value)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1 text-xs font-medium transition ${
                isActive
                  ? 'bg-violet-600 text-white'
                  : 'text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-900'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              {arch.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
