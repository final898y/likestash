'use client';

import { useState, useTransition } from 'react';
import { Globe, Link2, Loader2, Lock, Plus, X } from 'lucide-react';
import { quickAddUrlAction } from '@/actions/collection-actions';
import type { CategorySummaryDto } from '@/lib/search';

interface QuickAddUrlModalProps {
  open: boolean;
  categories: CategorySummaryDto[];
  onClose: () => void;
}

export function QuickAddUrlModal({
  open,
  categories,
  onClose,
}: QuickAddUrlModalProps) {
  const [isPending, startTransition] = useTransition();
  const [url, setUrl] = useState('');
  const [categorySlug, setCategorySlug] = useState('ai-agent-devtools');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [tagsInput, setTagsInput] = useState('');
  const [note, setNote] = useState('');
  const [error, setError] = useState<string | null>(null);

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
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4 backdrop-blur-xs">
      <div className="w-full max-w-lg rounded-2xl border border-stone-200 bg-white p-6 shadow-xl dark:border-stone-800 dark:bg-stone-900">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300">
              <Link2 className="h-4 w-4" />
            </div>
            <div>
              <h2 className="text-base font-bold">快速貼網址入庫</h2>
              <p className="text-xs text-stone-500 dark:text-stone-400">
                自動識別 YouTube / X / 技術 Blog / Web 並以零 AI 抓取 OG 標題與預覽圖
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            aria-label="關閉視窗"
            className="rounded-lg p-1.5 text-stone-400 hover:bg-stone-100 dark:hover:bg-stone-800"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="mt-5 space-y-4">
          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
              目標網址 (URL) *
            </label>
            <input
              type="url"
              required
              value={url}
              onChange={(e) => setUrl(e.target.value)}
              placeholder="https://..."
              className="mt-1 w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2.5 text-sm outline-none focus:border-violet-500 focus:bg-white dark:border-stone-800 dark:bg-stone-950"
            />
          </div>

          <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                主分類
              </label>
              <select
                value={categorySlug}
                onChange={(e) => setCategorySlug(e.target.value)}
                className="mt-1 w-full rounded-xl border border-stone-200 bg-stone-50 px-3 py-2 text-sm outline-none dark:border-stone-800 dark:bg-stone-950"
              >
                {categories.map((c) => (
                  <option key={c.slug} value={c.slug}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
                公開展示權限
              </label>
              <div className="mt-1 grid grid-cols-2 gap-1.5">
                <button
                  type="button"
                  onClick={() => setVisibility('public')}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-medium transition ${
                    visibility === 'public'
                      ? 'border-emerald-600 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/50 dark:text-emerald-300'
                      : 'border-stone-200 text-stone-600 dark:border-stone-800 dark:text-stone-400'
                  }`}
                >
                  <Globe className="h-3.5 w-3.5" />
                  公開展示
                </button>
                <button
                  type="button"
                  onClick={() => setVisibility('private')}
                  className={`inline-flex items-center justify-center gap-1 rounded-xl border py-2 text-xs font-medium transition ${
                    visibility === 'private'
                      ? 'border-amber-600 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-300'
                      : 'border-stone-200 text-stone-600 dark:border-stone-800 dark:text-stone-400'
                  }`}
                >
                  <Lock className="h-3.5 w-3.5" />
                  僅本人私密
                </button>
              </div>
            </div>
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
              標籤（選填，以逗號或空白分隔）
            </label>
            <input
              type="text"
              value={tagsInput}
              onChange={(e) => setTagsInput(e.target.value)}
              placeholder="Next.js, CloudRun, 架構設計"
              className="mt-1 w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-sm outline-none dark:border-stone-800 dark:bg-stone-950"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-stone-700 dark:text-stone-300">
              個人筆記（選填，僅管理員本人可見）
            </label>
            <textarea
              rows={2}
              value={note}
              onChange={(e) => setNote(e.target.value)}
              placeholder="記錄收藏動機或待辦事項..."
              className="mt-1 w-full rounded-xl border border-stone-200 bg-stone-50 px-3.5 py-2 text-sm outline-none dark:border-stone-800 dark:bg-stone-950"
            />
          </div>

          {error && (
            <div className="rounded-xl border border-rose-200 bg-rose-50 p-3 text-xs text-rose-800 dark:border-rose-900/60 dark:bg-rose-950/40 dark:text-rose-200">
              {error}
            </div>
          )}

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="rounded-xl px-4 py-2 text-xs font-medium text-stone-600 hover:bg-stone-100 dark:text-stone-400 dark:hover:bg-stone-800"
            >
              取消
            </button>
            <button
              type="submit"
              disabled={isPending || !url.trim()}
              className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-violet-500 disabled:opacity-50"
            >
              {isPending ? (
                <Loader2 className="h-3.5 w-3.5 animate-spin" />
              ) : (
                <Plus className="h-3.5 w-3.5" />
              )}
              {isPending ? '正在解析並入庫...' : '立即入庫'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
