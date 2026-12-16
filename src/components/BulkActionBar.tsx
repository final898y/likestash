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
        res.ok
          ? `已更新 ${res.updatedCount} 則分類並啟用防覆蓋鎖定`
          : (res.error ?? '更新失敗')
      );
      if (res.ok) onClearSelection();
    });
  }

  function handleBulkVisibility(vis: 'public' | 'private') {
    if (
      !confirmLargeBatch(
        vis === 'public' ? '設為公開書架' : '設為私密書房'
      )
    ) {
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
    <div className="fixed inset-x-4 bottom-5 z-40 mx-auto max-w-4xl rounded-xl border border-[#B5843C]/60 bg-[#2C221E]/96 p-3.5 text-[#FAF6EE] shadow-2xl backdrop-blur-md">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span
            className="rounded-md px-2.5 py-1 text-xs font-bold text-[#2C221E]"
            style={{ background: 'var(--brass-gradient)' }}
          >
            已選取 {count} 則藏書
          </span>

          <label className="inline-flex cursor-pointer items-center gap-1.5 text-xs text-[#F2E8D7]/85">
            <input
              type="checkbox"
              checked={skipStarred}
              onChange={(e) => setSkipStarred(e.target.checked)}
              className="rounded border-[#8F7E72] accent-[#B84A39]"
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
              className="rounded-lg border border-[#8F7E72]/50 bg-[#3B2E29] px-2.5 py-1.5 text-xs text-[#FAF6EE] outline-none"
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
              className="rounded-lg bg-[#68584D] px-2.5 py-1.5 text-xs font-medium text-[#FAF6EE] hover:bg-[#8F7E72] disabled:opacity-40"
            >
              套用分類
            </button>
          </div>

          <button
            type="button"
            disabled={isPending}
            onClick={() => handleBulkVisibility('public')}
            className="inline-flex items-center gap-1 rounded-lg bg-[#2E8B57]/85 px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#2E8B57]"
          >
            <Globe className="h-3.5 w-3.5" />
            設為公開
          </button>

          <button
            type="button"
            disabled={isPending}
            onClick={() => handleBulkVisibility('private')}
            className="inline-flex items-center gap-1 rounded-lg bg-[#966624] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#B5843C]"
          >
            <Lock className="h-3.5 w-3.5" />
            設為私密
          </button>

          <button
            type="button"
            disabled={isPending}
            onClick={handleBulkArchive}
            className="inline-flex items-center gap-1 rounded-lg bg-[#B84A39] px-2.5 py-1.5 text-xs font-medium text-white hover:bg-[#953628]"
          >
            <Archive className="h-3.5 w-3.5" />
            封存
          </button>

          <button
            type="button"
            disabled={isPending}
            onClick={handleExportMarkdown}
            className="inline-flex items-center gap-1 rounded-lg border border-[#8F7E72]/60 px-2.5 py-1.5 text-xs font-medium text-[#FAF6EE] hover:bg-white/10"
          >
            {isPending ? (
              <Loader2 className="h-3.5 w-3.5 animate-spin" />
            ) : (
              <Download className="h-3.5 w-3.5" />
            )}
            匯出 MD
          </button>

          <button
            type="button"
            onClick={onClearSelection}
            aria-label="取消選取"
            className="rounded-lg p-1.5 text-[#F2E8D7]/70 hover:bg-white/10 hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>
      </div>

      {feedback && (
        <div className="mt-2 text-xs text-[#F5DBA2]">{feedback}</div>
      )}
    </div>
  );
}
