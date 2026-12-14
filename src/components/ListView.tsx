'use client';

import {
  CheckSquare,
  Clock,
  ExternalLink,
  Globe,
  Layers,
  Lock,
  MessageSquare,
  Square,
  Star,
} from 'lucide-react';
import type { CollectionItemDto } from '@/lib/search';
import { sanitizeExternalUrl } from '@/lib/url-normalizer';

interface ListViewProps {
  items: CollectionItemDto[];
  isAdmin: boolean;
  selectedIds: Set<number>;
  onToggleSelect: (id: number) => void;
  onOpenDetail: (item: CollectionItemDto) => void;
  onClickTag: (tag: string) => void;
}

function formatDuration(sec?: number): string | null {
  if (!sec || sec <= 0) return null;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}

export function ListView({
  items,
  isAdmin,
  selectedIds,
  onToggleSelect,
  onOpenDetail,
  onClickTag,
}: ListViewProps) {
  return (
    <div className="space-y-3">
      {items.map((item) => {
        const safeUrl = sanitizeExternalUrl(item.url);
        const isSelected = selectedIds.has(item.id);
        const hasPrivateThumb =
          item.mode === 'admin' && Boolean(item.thumbnailUrl);
        const durationLabel = formatDuration(item.platformBadges.durationSec);

        return (
          <article
            key={item.id}
            className={`group relative flex items-stretch overflow-hidden rounded-2xl border bg-white transition hover:shadow-sm dark:bg-stone-900 ${
              isSelected
                ? 'border-violet-500 ring-2 ring-violet-500/30'
                : 'border-stone-200 dark:border-stone-800'
            }`}
          >
            {/* 左側主題分類色條（公開與私人皆提供直覺分類視覺錨點） */}
            <div
              className="w-1.5 shrink-0"
              style={{ backgroundColor: item.categoryColor }}
            />

            <div className="flex flex-1 flex-col justify-between gap-3 p-4 sm:flex-row sm:items-start">
              {/* 左側管理員勾選框 */}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onToggleSelect(item.id)}
                  aria-label="勾選此項目"
                  className="mt-0.5 self-start text-stone-400 hover:text-violet-600 dark:hover:text-violet-400"
                >
                  {isSelected ? (
                    <CheckSquare className="h-4 w-4 text-violet-600 dark:text-violet-400" />
                  ) : (
                    <Square className="h-4 w-4" />
                  )}
                </button>
              )}

              {/* 主文字內容區（純文字 TEXT_ONLY / missing 時自動滿版不留空白框） */}
              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-stone-500 dark:text-stone-400">
                  <span
                    className="inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 font-medium text-white"
                    style={{ backgroundColor: item.categoryColor }}
                  >
                    {item.categoryName}
                  </span>

                  <span className="rounded bg-stone-100 px-2 py-0.5 font-medium uppercase dark:bg-stone-800">
                    {item.platform}
                  </span>

                  {item.domain &&
                    !['instagram.com', 'threads.net'].includes(item.domain) && (
                      <span className="inline-flex items-center gap-1 text-stone-500">
                        <Globe className="h-3 w-3" />
                        {item.domain}
                      </span>
                    )}

                  {(item.authorUsername || item.authorName) && (
                    <span className="font-medium text-stone-700 dark:text-stone-300">
                      {item.authorUsername
                        ? `@${item.authorUsername}`
                        : item.authorName}
                    </span>
                  )}

                  {item.threadParts > 1 && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-violet-50 px-2 py-0.5 font-medium text-violet-700 dark:bg-violet-950/60 dark:text-violet-300">
                      <MessageSquare className="h-3 w-3" />
                      作者串文共 {item.threadParts} 則
                    </span>
                  )}

                  {durationLabel && (
                    <span className="inline-flex items-center gap-1 rounded bg-stone-100 px-1.5 py-0.5 dark:bg-stone-800">
                      <Clock className="h-3 w-3" />
                      {durationLabel}
                    </span>
                  )}

                  {item.platformBadges.readingTimeMin && (
                    <span className="rounded bg-stone-100 px-1.5 py-0.5 dark:bg-stone-800">
                      約 {item.platformBadges.readingTimeMin} 分鐘閱讀
                    </span>
                  )}

                  {item.mode === 'admin' && item.visibility === 'private' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-amber-100 px-2 py-0.5 font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-300">
                      <Lock className="h-3 w-3" />
                      私密
                    </span>
                  )}

                  {item.mode === 'admin' && item.isStarred && (
                    <Star className="h-3.5 w-3.5 fill-amber-400 text-amber-500" />
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onOpenDetail(item)}
                  className="mt-2 block w-full text-left"
                >
                  {item.title && (
                    <h3 className="text-base font-semibold text-stone-900 group-hover:text-violet-600 dark:text-stone-100 dark:group-hover:text-violet-400">
                      {item.title}
                    </h3>
                  )}
                  <p
                    className={`leading-relaxed text-stone-700 dark:text-stone-300 ${
                      item.title ? 'mt-1 line-clamp-2 text-sm' : 'line-clamp-3 text-sm font-medium'
                    }`}
                  >
                    {item.summary || '（點擊展開檢視結構化資訊）'}
                  </p>
                </button>

                {item.mode === 'admin' && item.userNote && (
                  <p className="mt-2 rounded-lg bg-amber-50/80 px-2.5 py-1.5 text-xs text-amber-900 dark:bg-amber-950/30 dark:text-amber-200">
                    📝 筆記：{item.userNote}
                  </p>
                )}

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.tags.slice(0, 6).map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => onClickTag(tag)}
                        className="rounded-md bg-stone-100 px-2 py-0.5 text-xs text-stone-600 transition hover:bg-violet-100 hover:text-violet-700 dark:bg-stone-800 dark:text-stone-400 dark:hover:bg-violet-950 dark:hover:text-violet-300"
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-3 text-xs text-stone-400">
                    {(item.collectedAt || item.postCreatedAt) && (
                      <span>
                        {(item.collectedAt ?? item.postCreatedAt ?? '').slice(
                          0,
                          10
                        )}
                      </span>
                    )}
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-violet-600 hover:underline dark:text-violet-400"
                      >
                        開啟原文
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* 右側代表縮圖（僅管理員且 thumbnail_status === 'done' 時渲染） */}
              {hasPrivateThumb && item.thumbnailUrl && (
                <button
                  type="button"
                  onClick={() => onOpenDetail(item)}
                  className="relative h-28 w-full shrink-0 overflow-hidden rounded-xl bg-stone-100 sm:h-24 sm:w-28 dark:bg-stone-800"
                >
                  <img
                    src={item.thumbnailUrl}
                    alt={item.title || item.summary.slice(0, 30)}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                  {item.isRepresentativeOnly && item.mediaCount > 1 && (
                    <span className="absolute right-1.5 bottom-1.5 inline-flex items-center gap-0.5 rounded bg-black/70 px-1.5 py-0.5 text-[10px] font-medium text-white">
                      <Layers className="h-2.5 w-2.5" />
                      1/{item.mediaCount}
                    </span>
                  )}
                </button>
              )}
            </div>
          </article>
        );
      })}
    </div>
  );
}
