'use client';

import { Sparkles } from 'lucide-react';
import type { AdminCollectionItemDto } from '@/lib/search';
import { getWashiSwatch } from '@/lib/washi-theme';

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
    <section className="rounded-xl border border-[#B5843C]/40 bg-[#F2E8D7]/85 p-4 shadow-xs">
      <div className="mb-2.5 flex items-center justify-between gap-2">
        <div className="flex items-center gap-2 text-xs font-bold text-[#84581B]">
          <Sparkles className="h-3.5 w-3.5" />
          <span className="font-serif-editorial">
            書房每日拾遺（Daily Review · 管理員專屬）
          </span>
        </div>
        <span className="font-mono-code text-[10.5px] text-[#8F7E72]">
          EX·LIBRIS MEMO
        </span>
      </div>

      <div className="grid gap-2.5 md:grid-cols-2">
        {items.map((item) => {
          const swatch = getWashiSwatch(item.categorySlug);
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => onSelectItem(item)}
              className="flex cursor-pointer items-start gap-2.5 rounded-lg border border-[#8F7E72]/28 bg-[#FAF6EE]/95 p-3 text-left transition hover:-translate-y-0.5 hover:border-[#B5843C]/65 hover:shadow-xs"
            >
              <span
                className="mt-1.5 h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: swatch.dot }}
              />
              <div className="min-w-0 flex-1">
                <div className="flex items-center gap-1.5 text-[11px] text-[#8F7E72]">
                  <span className="font-mono-code uppercase">
                    {item.platform}
                  </span>
                  <span>/</span>
                  <span className="font-serif-editorial text-[#68584D]">
                    {item.categoryName}
                  </span>
                  {item.authorUsername && (
                    <>
                      <span>/</span>
                      <span className="font-mono-code truncate">
                        @{item.authorUsername}
                      </span>
                    </>
                  )}
                </div>
                <p className="font-serif-editorial mt-1 line-clamp-2 text-sm font-semibold text-[#2C221E]">
                  {item.title || item.summary || '（尚無摘要）'}
                </p>
              </div>
            </button>
          );
        })}
      </div>
    </section>
  );
}
