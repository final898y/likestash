'use client';

import { Sparkles } from 'lucide-react';
import type { AdminCollectionItemDto } from '@/lib/search';

interface DailyReviewBannerProps {
  items: AdminCollectionItemDto[];
  onSelectItem: (item: AdminCollectionItemDto) => void;
}

export function DailyReviewBanner({
  items,
  onSelectItem,
}: DailyReviewBannerProps) {
  if (items.length === 0) return null;

  return (
    <section className="rounded-2xl border border-violet-200/80 bg-gradient-to-r from-violet-50/90 via-white to-amber-50/60 p-4 dark:border-violet-900/50 dark:from-violet-950/30 dark:via-stone-900 dark:to-amber-950/20">
      <div className="mb-2.5 flex items-center gap-2 text-xs font-semibold text-violet-700 dark:text-violet-300">
        <Sparkles className="h-4 w-4" />
        <span>每日知識回顧（Daily Review · 管理員專屬）</span>
      </div>

      <div className="grid gap-3 md:grid-cols-2">
        {items.map((item) => (
          <button
            key={item.id}
            type="button"
            onClick={() => onSelectItem(item)}
            className="flex items-start gap-3 rounded-xl border border-stone-200/70 bg-white/90 p-3 text-left transition hover:border-violet-300 hover:shadow-xs dark:border-stone-800 dark:bg-stone-900/90 dark:hover:border-violet-700"
          >
            <span
              className="mt-1 h-2.5 w-2.5 shrink-0 rounded-full"
              style={{ backgroundColor: item.categoryColor }}
            />
            <div className="min-w-0 flex-1">
              <div className="flex items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                <span className="font-medium uppercase">{item.platform}</span>
                <span>·</span>
                <span>{item.categoryName}</span>
                {item.authorUsername && (
                  <>
                    <span>·</span>
                    <span className="truncate">@{item.authorUsername}</span>
                  </>
                )}
              </div>
              <p className="mt-1 line-clamp-2 text-sm font-medium text-stone-800 dark:text-stone-100">
                {item.title || item.summary || '（尚無摘要）'}
              </p>
            </div>
          </button>
        ))}
      </div>
    </section>
  );
}
