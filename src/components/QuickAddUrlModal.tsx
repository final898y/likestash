'use client';

import { useEffect, useRef, useState, useTransition } from 'react';
import { Globe, Link2, Loader2, Lock, Plus, X } from 'lucide-react';
import { quickAddUrlAction } from '@/actions/collection-actions';
import type { CategorySummaryDto } from '@/lib/search';

interface QuickAddUrlModalProps {
  open: boolean;
  defaultCategorySlug?: string;
  categories: CategorySummaryDto[];
  onClose: () => void;
}

export function QuickAddUrlModal({
  open,
  defaultCategorySlug,
  categories,
  onClose,
}: QuickAddUrlModalProps) {
  const dialogRef = useRef<HTMLDialogElement>(null);
  const [isPending, startTransition] = useTransition();
  const [url, setUrl] = useState('');
  const [categorySlug, setCategorySlug] = useState(
    defaultCategorySlug && defaultCategorySlug !== 'all'
      ? defaultCategorySlug
      : (categories[0]?.slug ?? 'ai-agent-devtools')
  );
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [tagsInput, setTagsInput] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (defaultCategorySlug && defaultCategorySlug !== 'all') {
      setCategorySlug(defaultCategorySlug);
    }
  }, [defaultCategorySlug]);

  useEffect(() => {
    const dialog = dialogRef.current;
    if (!dialog) return;
    if (open && !dialog.open) {
      dialog.showModal();
    } else if (!open && dialog.open) {
      dialog.close();
    }
  }, [open]);

  if (!open) return null;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setError(null);

    startTransition(async () => {
      const res = await quickAddUrlAction({
        url: url.trim(),
        categorySlug,
        visibility,
        tagsInput,
        note,
      });

      if (!res.ok) {
        setError(res.error ?? '新增失敗');
        return;
      }

      setUrl('');
      setTagsInput('');
      setNote('');
      onClose();
    });
  }

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby="quick-add-modal-title"
      onClose={onClose}
      onClick={(e) => {
        if (e.target === dialogRef.current) onClose();
      }}
      className="m-auto w-full max-w-lg rounded-2xl border border-[#8F7E72]/40 bg-[#FAF6EE] p-0 text-[#2C221E] shadow-2xl backdrop:bg-[#1C1109]/50 backdrop:backdrop-blur-xs"
    >
      <div className="p-6">
        <div className="flex items-center justify-between border-b border-[#8F7E72]/25 pb-4">
          <div className="flex items-center gap-2.5">
            <div
              className="flex h-9 w-9 items-center justify-center rounded-lg text-[#2C221E]"
              style={{ background: 'var(--brass-gradient)' }}
            >
              <Link2 className="h-4 w-4" />
            </div>
            <div>
              <h2
                id="quick-add-modal-title"
                className="font-serif-editorial text-base font-bold text-[#2C221E]"
              >
                進階剪貼入冊（附標籤與書房筆記）
              </h2>
              <p className="text-xs text-[#68584D]">
                自動識別 YouTube / X / 技術 Blog / Web，零 AI 秒抓 OpenGraph 標題與預覽圖
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="flex h-7 w-7 items-center justify-center rounded-full border border-[#8F7E72]/35 text-[#68584D] transition hover:border-[#B84A39] hover:bg-[#B84A39] hover:text-white"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-4 space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#68584D]">
              目標網址 (URL) *
            </label>
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              className="mt-1 w-full rounded-xl border border-[#8F7E72]/40 bg-white/85 px-3.5 py-2.5 text-sm text-[#2C221E] outline-none focus:border-[#B84A39] focus:ring-2 focus:ring-[#B84A39]/15"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-[#68584D]">
                歸入主題分類
              </label>
              <select
                value={categorySlug}
                onChange={(e) => setCategorySlug(e.target.value)}
                className="mt-1 w-full rounded-xl border border-[#8F7E72]/40 bg-white/85 px-3 py-2 text-sm text-[#2C221E] outline-none focus:border-[#B84A39]"
              >
                {categories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-[#68584D]">
                書架可見度
              </label>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setVisibility('public')}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-medium transition ${
                    visibility === 'public'
                      ? 'border-[#2E8B57] bg-[#2E8B57]/12 text-[#2E8B57]'
                      : 'border-[#8F7E72]/35 text-[#68584D]'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  公開書架
                </button>
                <button
                  type="button"
                  onClick={() => setVisibility('private')}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-medium transition ${
                    visibility === 'private'
                      ? 'border-[#C88A24] bg-[#F5DBA2]/45 text-[#84581B]'
                      : 'border-[#8F7E72]/35 text-[#68584D]'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  私密書房
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-[#68584D]">
              索引標籤（選填，以逗號或空白分隔）
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Next.js, CloudRun, 架構設計"
              className="mt-1 w-full rounded-xl border border-[#8F7E72]/40 bg-white/85 px-3.5 py-2 text-sm text-[#2C221E] outline-none focus:border-[#B84A39]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#68584D]">
              書房私密筆記（選填，僅管理員本人可見）
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="記錄收藏動機或待辦事項..."
              className="mt-1 w-full rounded-xl border border-[#8F7E72]/40 bg-white/85 px-3.5 py-2 text-sm text-[#2C221E] outline-none focus:border-[#B84A39]"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-[#B84A39]/40 bg-[#B84A39]/10 p-3 text-xs text-[#B84A39]">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-full px-4 py-2 text-xs font-medium text-[#68584D] hover:bg-[#F2E8D7]"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isPending || !url.trim()}
              className="inline-flex items-center gap-1.5 rounded-full bg-[#2C221E] px-4 py-2 text-xs font-semibold text-[#FAF6EE] transition hover:bg-[#B84A39] disabled:opacity-50"
            >
              {isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              {isPending ? '正在解析並入冊...' : '立即入冊'}
            </button>
          </div>
        </form>
      </div>
    </dialog>
  );
}
