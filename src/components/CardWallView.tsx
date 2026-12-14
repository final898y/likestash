'use client';

import {
  CheckSquare,
  ExternalLink,
  Layers,
  Lock,
  MessageSquare,
  Square,
  Star,
} from 'lucide-react';
import type { CollectionItemDto } from '@/lib/search';
import { sanitizeExternalUrl } from '@/lib/url-normalizer';

interface CardWallViewProps {
  items: CollectionItemDto[];
  isAdmin: boolean;
  selectedIds: Set<number>;
  onToggleSelect: (id: number) => void;
  onOpenDetail: (item: CollectionItemDto) => void;
}

function computeAspectRatio(item: CollectionItemDto): string {
  if (
    item.thumbnailWidth &&
    item.thumbnailHeight &&
    item.thumbnailWidth > 0 &&
    item.thumbnailHeight > 0
  ) {
    const ratio = item.thumbnailWidth / item.thumbnailHeight;
    const clamped = Math.min(1.8, Math.max(0.75, ratio));
    return `${clamped.toFixed(3)} / 1`;
  }
  if (item.contentArchetype === 'video') return '16 / 9';
  if (item.contentArchetype === 'visual') return '4 / 5';
  return '16 / 10';
}

export function CardWallView({
  items,
  isAdmin,
  selectedIds,
  onToggleSelect,
  onOpenDetail,
}: CardWallViewProps) {
  return (
    <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
      {items.map((item) => {
        const safeUrl = sanitizeExternalUrl(item.url);
        const isSelected = selectedIds.has(item.id);
        const hasPrivateThumb =
          item.mode === 'admin' && Boolean(item.thumbnailUrl);

        return (
          <article
            key={item.id}
            className={`group flex flex-col overflow-hidden rounded-2xl border bg-white transition hover:shadow-md dark:bg-stone-900 ${
              isSelected
                ? 'border-violet-500 ring-2 ring-violet-500/30'
                : 'border-stone-200 dark:border-stone-800'
            }`}
          >
            {/* 零 CLS 預留比例框：管理員載入私有真圖；未登入公開展示一律渲染主題分類色卡 */}
            <div
              className="relative w-full overflow-hidden bg-stone-100 dark:bg-stone-800"
              style={{ aspectRatio: computeAspectRatio(item) }}
            >
              <button
                type="button"
                onClick={() => onOpenDetail(item)}
                className="block h-full w-full text-left"
              >
                {hasPrivateThumb && item.thumbnailUrl ? (
                  <img
                    src={item.thumbnailUrl}
                    alt={item.title || item.summary.slice(0, 40)}
                    loading="lazy"
                    className="h-full w-full object-cover transition duration-300 group-hover:scale-[1.02]"
                  />
                ) : (
                  <div
                    className="flex h-full w-full flex-col justify-between p-4 text-white"
                    style={{
                      background: `linear-gradient(140deg, ${item.categoryColor} 0%, #1c1917 100%)`,
                    }}
                  >
                    <div className="flex items-center justify-between gap-2 text-xs font-medium opacity-90">
                      <span className="rounded-full bg-black/25 px-2.5 py-0.5 uppercase backdrop-blur-xs">
                        {item.platform}
                      </span>
                      <span>{item.categoryName}</span>
                    </div>

                    <p className="line-clamp-4 text-sm leading-relaxed font-medium text-white/95">
                      {item.title || item.summary || '點擊檢視結構化收藏摘要'}
                    </p>

                    <div className="text-[11px] opacity-75">
                      {item.mode === 'public'
                        ? '公開策展色卡 · 原圖受伺服器端版權隔離保護'
                        : item.thumbnailStatus === 'missing'
                          ? '純文字／無縮圖項目'
                          : '代表縮圖待同步'}
                    </div>
                  </div>
                )}
              </button>

              {/* 管理員勾選框與私密／星號標記 */}
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onToggleSelect(item.id)}
                  aria-label="勾選此項目"
                  className="absolute top-2.5 left-2.5 rounded-lg bg-black/55 p-1.5 text-white backdrop-blur-xs transition hover:bg-black/75"
                >
                  {isSelected ? (
                    <CheckSquare className="h-4 w-4 text-violet-300" />
                  ) : (
                    <Square className="h-4 w-4" />
                  )}
                </button>
              )}

              <div className="pointer-events-none absolute top-2.5 right-2.5 flex items-center gap-1">
                {item.mode === 'admin' && item.visibility === 'private' && (
                  <span className="inline-flex items-center gap-1 rounded-full bg-stone-900/80 px-2 py-0.5 text-[11px] font-medium text-amber-300 backdrop-blur-xs">
                    <Lock className="h-3 w-3" />
                    私密
                  </span>
                )}
                {item.mode === 'admin' && item.isStarred && (
                  <span className="rounded-full bg-stone-900/80 p-1 text-amber-400 backdrop-blur-xs">
                    <Star className="h-3 w-3 fill-amber-400" />
                  </span>
                )}
              </div>

              {/* 誠實標示多圖／輪播代表縮圖（Spec §6.2 #2） */}
              {item.isRepresentativeOnly && item.mediaCount > 1 && (
                <span className="pointer-events-none absolute right-2.5 bottom-2.5 inline-flex items-center gap-1 rounded-full bg-black/65 px-2.5 py-0.5 text-[11px] font-medium text-white backdrop-blur-xs">
                  <Layers className="h-3 w-3" />
                  代表縮圖 · 1/{item.mediaCount}
                </span>
              )}
            </div>

            {/* 卡片文字區 */}
            <div className="flex flex-1 flex-col justify-between p-4">
              <div>
                <div className="flex items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
                  <span className="inline-flex items-center gap-1.5 font-medium">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: item.categoryColor }}
                    />
                    {item.categoryName}
                  </span>
                  {item.threadParts > 1 && (
                    <span className="inline-flex items-center gap-1 rounded bg-stone-100 px-1.5 py-0.5 text-[11px] dark:bg-stone-800">
                      <MessageSquare className="h-3 w-3" />
                      串文 {item.threadParts} 則
                    </span>
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onOpenDetail(item)}
                  className="mt-2 block w-full text-left"
                >
                  {item.title && (
                    <h3 className="line-clamp-2 text-sm font-semibold text-stone-900 group-hover:text-violet-600 dark:text-stone-100 dark:group-hover:text-violet-400">
                      {item.title}
                    </h3>
                  )}
                  <p
                    className={`line-clamp-3 text-xs leading-relaxed text-stone-600 dark:text-stone-300 ${
                      item.title ? 'mt-1' : 'text-sm font-medium text-stone-800 dark:text-stone-200'
                    }`}
                  >
                    {item.summary || '（尚無 AI 摘要）'}
                  </p>
                </button>
              </div>

              <div className="mt-3 pt-2.5 border-t border-stone-100 dark:border-stone-800/80 flex items-center justify-between gap-2 text-xs text-stone-500 dark:text-stone-400">
                <span className="truncate">
                  {item.authorUsername
                    ? `@${item.authorUsername}`
                    : item.authorName || item.domain || item.platform}
                </span>

                {safeUrl && (
                  <a
                    href={safeUrl}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="inline-flex shrink-0 items-center gap-1 text-violet-600 hover:underline dark:text-violet-400"
                  >
                    原文
                    <ExternalLink className="h-3 w-3" />
                  </a>
                )}
              </div>
            </div>
          </article>
        );
      })}
    </div>
  );
}
