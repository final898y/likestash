'use client';

import { Lock, RotateCcw, Star, Tag } from 'lucide-react';
import type { ItemStatus, VisibilityMode } from '@/db/schema';
import type { CategorySummaryDto, TagSummaryDto } from '@/lib/search';
import { getWashiSwatch, WASHI_SWATCHES } from '@/lib/washi-theme';

interface FilterBarProps {
  isAdmin: boolean;
  categories: CategorySummaryDto[];
  totalAllCount: number;
  topTags: TagSummaryDto[];
  activeCategorySlug: string;
  activeTag: string;
  hasSearchQuery: boolean;
  sortBy: 'collected' | 'posted';
  status: ItemStatus | 'all';
  visibility: VisibilityMode | 'all';
  starredOnly: boolean;
  onSelectCategory: (slug: string) => void;
  onSelectTag: (tag: string) => void;
  onChangeSort: (sortBy: 'collected' | 'posted') => void;
  onChangeStatus: (status: ItemStatus | 'all') => void;
  onChangeVisibility: (visibility: VisibilityMode | 'all') => void;
  onToggleStarred: () => void;
  onResetFilters: () => void;
}

export function FilterBar({
  isAdmin,
  categories,
  totalAllCount,
  topTags,
  activeCategorySlug,
  activeTag,
  hasSearchQuery,
  sortBy,
  status,
  visibility,
  starredOnly,
  onSelectCategory,
  onSelectTag,
  onChangeSort,
  onChangeStatus,
  onChangeVisibility,
  onToggleStarred,
  onResetFilters,
}: FilterBarProps) {
  const activeCategoryObj = categories.find(
    (c) => c.slug === activeCategorySlug
  );
  const activeCategoryLabel =
    activeCategorySlug === 'all'
      ? '全部藏書'
      : (activeCategoryObj?.name ?? activeCategorySlug);

  const hasActiveFilter =
    activeCategorySlug !== 'all' ||
    Boolean(activeTag) ||
    hasSearchQuery ||
    status !== 'all' ||
    visibility !== 'all' ||
    starredOnly;

  const allSwatch = WASHI_SWATCHES.linen;

  return (
    <section aria-label="主題分類與進階篩選" className="space-y-3.5">
      {/* 標題與當前分類狀態提示 */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2">
          <span className="font-serif-editorial text-sm font-bold text-[#2C221E]">
            主題和紙索引
          </span>
          <span className="font-mono-code text-[11px] text-[#8F7E72]">
            WASHI · CATEGORY RAIL
          </span>
        </div>

        <div className="flex items-center gap-2.5 text-xs text-[#68584D]">
          <span>
            當前書架：
            <strong className="font-serif-editorial text-[#2C221E]">
              {activeCategoryLabel}
            </strong>
          </span>

          {hasActiveFilter && (
            <button
              type="button"
              onClick={onResetFilters}
              className="inline-flex items-center gap-1 rounded-full border border-[#B84A39]/35 bg-[#B84A39]/8 px-2.5 py-0.5 text-[11px] font-medium text-[#B84A39] transition hover:bg-[#B84A39]/15"
            >
              <RotateCcw className="h-3 w-3" />
              重設篩選
            </button>
          )}
        </div>
      </div>

      {/* 4.3 和紙分類便利貼列 (桌面 6 欄 / 平板 3 欄 / 手機單行橫向捲動 130px) */}
      <div className="washi-rail pt-1.5">
        {/* 第一張：全部藏書 (all) */}
        <button
          type="button"
          data-active={activeCategorySlug === 'all' ? 'true' : 'false'}
          onClick={() => onSelectCategory('all')}
          className="washi-note cursor-pointer"
          style={{
            backgroundColor: allSwatch.bg,
            border: `1px solid ${allSwatch.border}`,
          }}
        >
          <span
            aria-hidden="true"
            className="washi-tape"
            style={{ backgroundColor: allSwatch.tapeBg }}
          />
          <div className="flex items-center justify-between gap-1.5">
            <span className="inline-flex items-center gap-1.5">
              <span
                className="h-2.5 w-2.5 shrink-0 rounded-full"
                style={{ backgroundColor: allSwatch.dot }}
              />
              <span className="font-serif-editorial line-clamp-1 text-[13px] font-bold text-[#2C221E]">
                全部藏書
              </span>
            </span>
            <span className="font-mono-code shrink-0 text-[11px] text-[#68584D]">
              {totalAllCount}
            </span>
          </div>
          <div className="font-mono-code mt-1 truncate text-[10.5px] text-[#8F7E72]">
            all
          </div>
        </button>

        {/* 動態資料庫分類便利貼 */}
        {categories.map((cat, idx) => {
          const swatch = getWashiSwatch(cat.slug, idx);
          const isSelected = activeCategorySlug === cat.slug;
          return (
            <button
              key={cat.slug}
              type="button"
              data-active={isSelected ? 'true' : 'false'}
              onClick={() => onSelectCategory(isSelected ? 'all' : cat.slug)}
              className="washi-note cursor-pointer"
              style={{
                backgroundColor: swatch.bg,
                border: `1px solid ${swatch.border}`,
              }}
            >
              <span
                aria-hidden="true"
                className="washi-tape"
                style={{ backgroundColor: swatch.tapeBg }}
              />
              <div className="flex items-center justify-between gap-1.5">
                <span className="inline-flex min-w-0 items-center gap-1.5">
                  <span
                    className="h-2.5 w-2.5 shrink-0 rounded-full"
                    style={{ backgroundColor: swatch.dot }}
                  />
                  <span className="font-serif-editorial truncate text-[13px] font-bold text-[#2C221E]">
                    {cat.name}
                  </span>
                </span>
                <span className="font-mono-code inline-flex shrink-0 items-center gap-0.5 text-[11px] text-[#68584D]">
                  {!cat.isPublic && (
                    <Lock className="h-2.5 w-2.5 text-[#966624]" />
                  )}
                  {cat.count}
                </span>
              </div>
              <div className="font-mono-code mt-1 truncate text-[10.5px] text-[#8F7E72]">
                {cat.slug}
              </div>
            </button>
          );
        })}
      </div>

      {/* 次級書目排序與管理員進階篩選列 */}
      <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
        <div className="flex flex-wrap items-center gap-2">
          <select
            value={sortBy}
            onChange={(e) =>
              onChangeSort(e.target.value as 'collected' | 'posted')
            }
            aria-label="排序依據"
            className="rounded-full border border-[#8F7E72]/35 bg-[#F2E8D7]/75 px-3 py-1.5 text-xs font-medium text-[#2C221E] outline-none transition focus:border-[#B84A39]"
          >
            <option value="collected">依收藏入冊時間</option>
            <option value="posted">依原始發布日期</option>
          </select>

          {isAdmin && (
            <>
              <select
                value={status}
                onChange={(e) =>
                  onChangeStatus(e.target.value as ItemStatus | 'all')
                }
                aria-label="整理狀態篩選"
                className="rounded-full border border-[#8F7E72]/35 bg-[#F2E8D7]/75 px-3 py-1.5 text-xs font-medium text-[#2C221E] outline-none transition focus:border-[#B84A39]"
              >
                <option value="all">全部未封存</option>
                <option value="inbox">收件匣 (Inbox)</option>
                <option value="actionable">待辦行動 (Actionable)</option>
                <option value="reference">知識參考 (Reference)</option>
                <option value="archived">已封存 (Archived)</option>
              </select>

              <select
                value={visibility}
                onChange={(e) =>
                  onChangeVisibility(e.target.value as VisibilityMode | 'all')
                }
                aria-label="公開或私密篩選"
                className="rounded-full border border-[#8F7E72]/35 bg-[#F2E8D7]/75 px-3 py-1.5 text-xs font-medium text-[#2C221E] outline-none transition focus:border-[#B84A39]"
              >
                <option value="all">全部可見度</option>
                <option value="public">公開書架 (Public)</option>
                <option value="private">私密書房 (Private)</option>
              </select>

              <button
                type="button"
                onClick={onToggleStarred}
                className={`inline-flex items-center gap-1 rounded-full border px-3 py-1.5 text-xs font-medium transition ${
                  starredOnly
                    ? 'border-[#C88A24] bg-[#F5DBA2]/45 text-[#2C221E]'
                    : 'border-[#8F7E72]/35 bg-[#F2E8D7]/75 text-[#68584D] hover:border-[#8F7E72]/65 hover:text-[#2C221E]'
                }`}
              >
                <Star
                  className={`h-3.5 w-3.5 ${
                    starredOnly
                      ? 'fill-[#C88A24] text-[#966624]'
                      : 'text-[#8F7E72]'
                  }`}
                />
                星號藏書
              </button>
            </>
          )}
        </div>

        {/* 熱門標籤雲 */}
        {topTags.length > 0 && (
          <div className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 text-[11px] text-[#8F7E72]">
              <Tag className="h-3 w-3" />
              索引籤：
            </span>
            {topTags.slice(0, 8).map((t) => {
              const isSelected = activeTag === t.name;
              return (
                <button
                  key={t.name}
                  type="button"
                  onClick={() => onSelectTag(isSelected ? '' : t.name)}
                  className={`font-mono-code rounded-full border px-2.5 py-0.5 text-[11px] transition ${
                    isSelected
                      ? 'border-[#2C221E] bg-[#2C221E] font-medium text-[#FAF6EE]'
                      : 'border-[#8F7E72]/30 bg-[#FAF6EE]/80 text-[#68584D] hover:border-[#2C221E]/50 hover:text-[#2C221E]'
                  }`}
                >
                  #{t.name}
                  <span className="ml-1 opacity-65">{t.count}</span>
                </button>
              );
            })}
          </div>
        )}
      </div>
    </section>
  );
}
