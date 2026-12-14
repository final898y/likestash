'use client';

import { useState, useTransition } from 'react';
import { Archive, Download, Globe, Loader2, Lock, X } from 'lucide-react';
import {
  bulkUpdateItemsAction,
  exportItemsMarkdownAction,
} from '@/actions/collection-actions';
import type { CategorySummaryDto } from '@/lib/search';

interface BulkActionBarProps {
  selectedIds: Set<number>;
  categories: CategorySummaryDto[];
  onClearSelection: () => void;
}

export function BulkActionBar({
  selectedIds,
  categories,
  onClearSelection,
}: BulkActionBarProps) {
  const [isPending, startTransition] = useTransition();
  const [skipStarred, setSkipStarred] = useState(true);
  const [targetCategory, setTargetCategory] = useState('');
  const [feedback, setFeedback] = useState<string | null>(null);

  const count = selectedIds.size;
  if (count === 0) return null;

  const idsArray = Array.from(selectedIds);

  function confirmLargeBatch(actionLabel: string): boolean {
    if (count > 50) {
      return window.confirm(
        `您即將對 ${count} 則收藏執行「${actionLabel}」（超過 50 則安全門檻），確定繼續嗎？`
      );
    }
    return true;
  }

  function handleBulkCategory() {
    if (!targetCategory) return;
    if (!confirmLargeBatch('批次修改分類')) return;

    startTransition(async () => {
      const res = await bulkUpdateItemsAction({
        itemIds: idsArray,
        categorySlug: targetCategory,
        skipStarred,
      });
      setFeedback(
        res.ok ? `已更新 ${res.updatedCount} 則分類並啟用防覆蓋鎖定` : (res.error ?? '更新失敗')
      );
      if (res.ok) onClearSelection();
    });
  }

  function handleBulkVisibility(vis: 'public' | 'private') {
    if (!confirmLargeBatch(vis === 'public' ? '設為公開展示' : '設為僅本人私密')) {
      return;
    }
    startTransition(async () => {
      const res = await bulkUpdateItemsAction({
        itemIds: idsArray,
        visibility: vis,
        skipStarred: false,
      });
      setFeedback(
        res.ok
          ? `已將 ${res.updatedCount} 則設為${vis === 'public' ? '公開' : '私密'}`
          : (res.error ?? '更新失敗')
      );
      if (res.ok) onClearSelection();
    });
  }

  function handleBulkArchive() {
    if (!confirmLargeBatch('批次封存')) return;
    startTransition(async () => {
      const res = await bulkUpdateItemsAction({
        itemIds: idsArray,
        status: 'archived',
        skipStarred,
      });
      setFeedback(
        res.ok ? `已封存 ${res.updatedCount} 則項目` : (res.error ?? '封存失敗')
      );
      if (res.ok) onClearSelection();
    });
  }

  function handleExportMarkdown() {
    startTransition(async () => {
      const res = await exportItemsMarkdownAction(idsArray);
      if (!res.ok || !res.markdown) {
        setFeedback(res.error ?? '匯出失敗');
        return;
      }
      const blob = new Blob([res.markdown], {
        type: 'text/markdown;charset=utf-8',
      });
      const url = URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = url;
      link.download = `likestash-export-${new Date().toISOString().slice(0, 10)}.md`;
      document.body.appendChild(link);
      link.click();
      link.remove();
      URL.revokeObjectURL(url);
      setFeedback(`已匯出 ${count} 則 Markdown`);
    });
  }

  return (
    <div className="fixed inset-x-4 bottom-5 z-40 mx-auto max-w-4xl rounded-2xl border border-stone-300 bg-stone-900/95 p-3.5 text-white shadow-xl backdrop-blur-md dark:border-stone-700">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="rounded-lg bg-violet-600 px-2.5 py-1 text-xs font-semibold">
            已選取 {count} 則
          </span>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-stone-300">
            <input
              type="checkbox"
              checked={skipStarred}
              onChange={(e) => setSkipStarred(e.target.checked)}
              className="rounded border-stone-600"
            />
            封存時略過星號項目
          </label>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1">
            <select
              value={targetCategory}
              onChange={(e) => setTargetCategory(e.target.value)}
              aria-label="批次切換分類"
              className="rounded-lg border border-stone-700 bg-stone-800 px-2.5 py-1.5 text-xs text-white outline-none"
            >
              <option value="">選擇目標分類...</option>
              {categories.map((c) => (
                <option key={c.slug} value={c.slug}>
                  {c.name}
                </option>
              ))}
            </select>
            <button
              type="button"
              disabled={!targetCategory || isPending}
              onClick={handleBulkCategory}
              className="rounded-lg bg-stone-700 px-2.5 py-1.5 text-xs font-medium hover:bg-stone-600 disabled:opacity-40"
            >
              套用分類
            </button>
          </div>

          <button
            type="button"
            disabled={isPending}
            onClick={() => handleBulkVisibility('public')}
            className="inline-flex items-center gap-1 rounded-lg bg-stone-800 px-2.5 py-1.5 text-xs font-medium hover:bg-stone-700"
          >
            <Globe className="h-3.5 w-3.5 text-emerald-400" />
            設為公開
          </button>

          <button
            type="button"
            disabled={isPending}
            onClick={() => handleBulkVisibility('private')}
            className="inline-flex items-center gap-1 rounded-lg bg-stone-800 px-2.5 py-1.5 text-xs font-medium hover:bg-stone-700"
          >
            <Lock className="h-3.5 w-3.5 text-amber-400" />
            設為私密
          </button>

          <button
            type="button"
            disabled={isPending}
            onClick={handleBulkArchive}
            className="inline-flex items-center gap-1 rounded-lg bg-stone-800 px-2.5 py-1.5 text-xs font-medium hover:bg-rose-900/70"
          >
            <Archive className="h-3.5 w-3.5" />
            封存
          </button>

          <button
            type="button"
            disabled={isPending}
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1.5 text-xs font-medium hover:bg-violet-500"
          >
            {isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            匯出 .md
          </button>

          <button
            type="button"
            onClick={onClearSelection}
            aria-label="取消選取"
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-800 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {feedback && (
        <p className="mt-2 text-xs text-violet-300">{feedback}</p>
      )}
    </div>
  );
}
