'use client';

import { useState } from 'react';
import { Lock, Search, Star, Tag, X } from 'lucide-react';
import type { ItemStatus, VisibilityMode } from '@/db/schema';
import type { CategorySummaryDto, TagSummaryDto } from '@/lib/search';

interface FilterBarProps {
  isAdmin: boolean;
  categories: CategorySummaryDto[];
  topTags: TagSummaryDto[];
  activeCategorySlug: string;
  activeTag: string;
  query: string;
  sortBy: 'collected' | 'posted';
  status: ItemStatus | 'all';
  visibility: VisibilityMode | 'all';
  starredOnly: boolean;
  onSelectCategory: (slug: string) => void;
  onSelectTag: (tag: string) => void;
  onSubmitQuery: (q: string) => void;
  onChangeSort: (sortBy: 'collected' | 'posted') => void;
  onChangeStatus: (status: ItemStatus | 'all') => void;
  onChangeVisibility: (visibility: VisibilityMode | 'all') => void;
  onToggleStarred: () => void;
  onResetFilters: () => void;
}

export function FilterBar({
  isAdmin,
  categories,
  topTags,
  activeCategorySlug,
  activeTag,
  query,
  sortBy,
  status,
  visibility,
  starredOnly,
  onSelectCategory,
  onSelectTag,
  onSubmitQuery,
  onChangeSort,
  onChangeStatus,
  onChangeVisibility,
  onToggleStarred,
  onResetFilters,
}: FilterBarProps) {
  const [draftQuery, setDraftQuery] = useState(query);

  const hasActiveFilter =
    activeCategorySlug !== 'all' ||
    Boolean(activeTag) ||
    Boolean(query) ||
    status !== 'all' ||
    visibility !== 'all' ||
    starredOnly;

  return (
    <div className="space-y-3">
      {/* 搜尋列與排序／管理員專屬狀態篩選 */}
      <div className="flex flex-wrap items-center gap-2.5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            onSubmitQuery(draftQuery.trim());
          }}
          className="relative min-w-[240px] flex-1"
        >
          <Search className="pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2 text-stone-400" />
          <input
            type="search"
            value={draftQuery}
            onChange={(e) => setDraftQuery(e.target.value)}
            placeholder={
              isAdmin
                ? '雙軌全文檢索：標題、摘要、合併原文、逐字稿、OCR、筆記...'
                : '公開檢索：標題、作者、網域、分類、標籤、AI 繁中摘要...'
            }
            className="w-full rounded-xl border border-stone-200 bg-white py-2 pr-9 pl-10 text-sm outline-none transition focus:border-violet-500 dark:border-stone-800 dark:bg-stone-900"
          />
          {draftQuery && (
            <button
              type="button"
              onClick={() => {
                setDraftQuery('');
                onSubmitQuery('');
              }}
              aria-label="清除搜尋詞"
              className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded p-0.5 text-stone-400 hover:text-stone-700 dark:hover:text-stone-200"
            >
              <X className="h-4 w-4" />
            </button>
          )}
        </form>

        <select
          value={sortBy}
          onChange={(e) =>
            onChangeSort(e.target.value as 'collected' | 'posted')
          }
          aria-label="排序依據"
          className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300"
        >
          <option value="collected">依收藏時間排序</option>
          <option value="posted">依原貼文發布日排序</option>
        </select>

        {isAdmin && (
          <>
            <select
              value={status}
              onChange={(e) =>
                onChangeStatus(e.target.value as ItemStatus | 'all')
              }
              aria-label="整理狀態篩選"
              className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300"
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
              className="rounded-xl border border-stone-200 bg-white px-3 py-2 text-xs font-medium text-stone-700 outline-none dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300"
            >
              <option value="all">全部可見度</option>
              <option value="public">公開展示 (Public)</option>
              <option value="private">僅本人私密 (Private)</option>
            </select>

            <button
              type="button"
              onClick={onToggleStarred}
              className={`inline-flex items-center gap-1 rounded-xl border px-3 py-2 text-xs font-medium transition ${
                starredOnly
                  ? 'border-amber-400 bg-amber-50 text-amber-800 dark:border-amber-600 dark:bg-amber-950/50 dark:text-amber-200'
                  : 'border-stone-200 bg-white text-stone-700 hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300'
              }`}
            >
              <Star
                className={`h-3.5 w-3.5 ${starredOnly ? 'fill-amber-400 text-amber-500' : ''}`}
              />
              星號精選
            </button>
          </>
        )}

        {hasActiveFilter && (
          <button
            type="button"
            onClick={() => {
              setDraftQuery('');
              onResetFilters();
            }}
            className="rounded-xl px-2.5 py-2 text-xs font-medium text-violet-600 hover:bg-violet-50 dark:text-violet-400 dark:hover:bg-violet-950/40"
          >
            重設篩選
          </button>
        )}
      </div>

      {/* 主分類色票膠囊列 */}
      <div className="flex flex-wrap items-center gap-1.5">
        <button
          type="button"
          onClick={() => onSelectCategory('all')}
          className={`rounded-full border px-3 py-1 text-xs font-medium transition ${
            activeCategorySlug === 'all'
              ? 'border-stone-900 bg-stone-900 text-white dark:border-stone-100 dark:bg-stone-100 dark:text-stone-900'
              : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300'
          }`}
        >
          全部分類
        </button>

        {categories.map((cat) => {
          const isSelected = activeCategorySlug === cat.slug;
          return (
            <button
              key={cat.slug}
              type="button"
              onClick={() =>
                onSelectCategory(isSelected ? 'all' : cat.slug)
              }
              className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-xs font-medium transition ${
                isSelected
                  ? 'border-transparent text-white shadow-xs'
                  : 'border-stone-200 bg-white text-stone-700 hover:border-stone-300 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-300'
              }`}
              style={
                isSelected ? { backgroundColor: cat.color } : undefined
              }
            >
              <span
                className="h-2 w-2 rounded-full"
                style={{
                  backgroundColor: isSelected ? '#ffffff' : cat.color,
                }}
              />
              <span>{cat.name}</span>
              {!cat.isPublic && (
                <Lock className="h-3 w-3 opacity-75" />
              )}
              <span className="opacity-70">{cat.count}</span>
            </button>
          );
        })}
      </div>

      {/* 熱門標籤雲 */}
      {topTags.length > 0 && (
        <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
          <span className="inline-flex items-center gap-1 text-xs text-stone-400">
            <Tag className="h-3 w-3" />
            熱門標籤：
          </span>
          {topTags.map((t) => {
            const isSelected = activeTag === t.name;
            return (
              <button
                key={t.name}
                type="button"
                onClick={() => onSelectTag(isSelected ? '' : t.name)}
                className={`rounded-md px-2 py-0.5 text-xs transition ${
                  isSelected
                    ? 'bg-violet-600 font-medium text-white'
                    : 'bg-stone-100 text-stone-600 hover:bg-stone-200 dark:bg-stone-900 dark:text-stone-400 dark:hover:bg-stone-800'
                }`}
              >
                #{t.name}
                <span className="ml-1 opacity-60">{t.count}</span>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
}
