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
import {
  formatDurationBadge,
  formatShortDate,
  getWashiSwatch,
} from '@/lib/washi-theme';

interface ListViewProps {
  items: CollectionItemDto[];
  isAdmin: boolean;
  selectedIds: Set<number>;
  onToggleSelect: (id: number) => void;
  onOpenDetail: (item: CollectionItemDto) => void;
  onClickTag: (tag: string) => void;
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
        const swatch = getWashiSwatch(item.categorySlug);
        const hasPrivateThumb =
          item.mode === 'admin' && Boolean(item.thumbnailUrl);
        const durationLabel = formatDurationBadge(
          item.platformBadges.durationSec
        );
        const dateStamp = formatShortDate(
          item.collectedAt ?? item.postCreatedAt
        );

        return (
          <article
            key={item.id}
            className={`stationery-card-lift group relative flex items-stretch overflow-hidden rounded-xl border bg-[#FAF6EE]/95 shadow-xs ${
              isSelected
                ? 'border-[#B84A39] outline-2 outline-[#B84A39]/35'
                : 'border-[#8F7E72]/32'
            }`}
          >
            {/* 左側和紙分類色條 */}
            <div
              className="w-1.5 shrink-0"
              style={{ backgroundColor: swatch.dot }}
            />

            <div className="flex flex-1 flex-col justify-between gap-3 p-4 sm:flex-row sm:items-start">
              {isAdmin && (
                <button
                  type="button"
                  onClick={() => onToggleSelect(item.id)}
                  aria-label="勾選此書目"
                  className="mt-0.5 self-start text-[#8F7E72] hover:text-[#B84A39]"
                >
                  {isSelected ? (
                    <CheckSquare className="h-4 w-4 text-[#B84A39]" />
                  ) : (
                    <Square className="h-4 w-4" />
                  )}
                </button>
              )}

              <div className="min-w-0 flex-1">
                <div className="flex flex-wrap items-center gap-2 text-xs text-[#68584D]">
                  <span
                    className="font-serif-editorial inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 font-bold text-[#2C221E]"
                    style={{
                      backgroundColor: swatch.bg,
                      border: `1px solid ${swatch.border}`,
                    }}
                  >
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: swatch.dot }}
                    />
                    {item.categoryName}
                  </span>

                  <span className="font-mono-code rounded border border-[#8F7E72]/30 bg-[#F2E8D7]/80 px-2 py-0.5 text-[11px] font-medium text-[#2C221E] uppercase">
                    {item.platform}
                  </span>

                  {item.domain &&
                    !['instagram.com', 'threads.net'].includes(item.domain) && (
                      <span className="font-mono-code inline-flex items-center gap-1 text-[11px] text-[#8F7E72]">
                        <Globe className="h-3 w-3" />
                        {item.domain}
                      </span>
                    )}

                  {(item.authorUsername || item.authorName) && (
                    <span className="font-mono-code text-[11px] font-medium text-[#68584D]">
                      {item.authorUsername
                        ? `@${item.authorUsername.replace(/^@/, '')}`
                        : item.authorName}
                    </span>
                  )}

                  {item.threadParts > 1 && (
                    <span className="font-mono-code inline-flex items-center gap-1 rounded-full border border-[#B84A39]/35 bg-[#B84A39]/8 px-2 py-0.5 text-[11px] font-medium text-[#B84A39]">
                      <MessageSquare className="h-3 w-3" />
                      串文 {item.threadParts} 則
                    </span>
                  )}

                  {durationLabel && (
                    <span className="font-mono-code inline-flex items-center gap-1 rounded bg-[#F2E8D7] px-1.5 py-0.5 text-[11px]">
                      <Clock className="h-3 w-3" />
                      {durationLabel}
                    </span>
                  )}

                  {item.platformBadges.readingTimeMin && (
                    <span className="font-mono-code rounded bg-[#F2E8D7] px-1.5 py-0.5 text-[11px]">
                      {item.platformBadges.readingTimeMin} min
                    </span>
                  )}

                  {item.mode === 'admin' && item.visibility === 'private' && (
                    <span className="inline-flex items-center gap-1 rounded-full bg-[#F5DBA2]/60 px-2 py-0.5 text-[11px] font-medium text-[#84581B]">
                      <Lock className="h-3 w-3" />
                      私密書房
                    </span>
                  )}

                  {item.mode === 'admin' && item.isStarred && (
                    <Star className="h-3.5 w-3.5 fill-[#C88A24] text-[#966624]" />
                  )}
                </div>

                <button
                  type="button"
                  onClick={() => onOpenDetail(item)}
                  className="mt-2 block w-full cursor-pointer text-left"
                >
                  {item.title && (
                    <h3 className="font-serif-editorial text-base font-bold text-[#2C221E] transition-colors group-hover:text-[#B84A39]">
                      {item.title}
                    </h3>
                  )}
                  <p
                    className={`leading-[1.7] text-[#68584D] ${
                      item.title ? 'mt-1 line-clamp-2 text-sm' : 'line-clamp-3 text-sm text-[#2C221E]'
                    }`}
                  >
                    {item.summary || '（點擊展開翻閱活頁摘要）'}
                  </p>
                </button>

                {item.mode === 'admin' && item.userNote && (
                  <p className="mt-2 rounded-lg border border-[#B5843C]/35 bg-[#F2E8D7]/80 px-2.5 py-1.5 text-xs text-[#2C221E]">
                    📝 書房筆記：{item.userNote}
                  </p>
                )}

                <div className="mt-2.5 flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {item.tags.slice(0, 6).map((tag) => (
                      <button
                        key={tag}
                        type="button"
                        onClick={() => onClickTag(tag)}
                        className="font-mono-code rounded-full border border-[#8F7E72]/28 bg-[#F2E8D7]/65 px-2 py-0.5 text-[11px] text-[#68584D] transition hover:border-[#B84A39] hover:text-[#B84A39]"
                      >
                        #{tag}
                      </button>
                    ))}
                  </div>

                  <div className="flex items-center gap-3 text-xs text-[#8F7E72]">
                    <time className="font-mono-code text-[11px]">
                      {dateStamp}
                    </time>
                    {safeUrl && (
                      <a
                        href={safeUrl}
                        target="_blank"
                        rel="noopener noreferrer"
                        className="inline-flex items-center gap-1 font-medium text-[#2C221E] transition-colors hover:text-[#B84A39]"
                      >
                        原始出處
                        <ExternalLink className="h-3 w-3" />
                      </a>
                    )}
                  </div>
                </div>
              </div>

              {/* 右側私有縮圖（僅管理員且有縮圖時顯示） */}
              {hasPrivateThumb && item.thumbnailUrl && (
                <button
                  type="button"
                  onClick={() => onOpenDetail(item)}
                  className="relative h-28 w-full shrink-0 cursor-pointer overflow-hidden rounded-lg border border-[#8F7E72]/30 bg-[#EFE7D8] sm:h-24 sm:w-28"
                >
                  <img
                    src={item.thumbnailUrl}
                    alt={item.title || item.summary.slice(0, 30)}
                    loading="lazy"
                    className="h-full w-full object-cover"
                  />
                  {item.isRepresentativeOnly && item.mediaCount > 1 && (
                    <span className="font-mono-code absolute right-1.5 bottom-1.5 inline-flex items-center gap-0.5 rounded bg-[#2C221E]/80 px-1.5 py-0.5 text-[10px] text-[#FAF6EE]">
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
