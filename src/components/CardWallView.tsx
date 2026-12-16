'use client';

import {
  CheckSquare,
  Clock,
  Layers,
  Lock,
  MessageSquare,
  Square,
  Star,
} from 'lucide-react';
import type { CollectionItemDto } from '@/lib/search';
import {
  formatDurationBadge,
  formatShortDate,
  getWashiSwatch,
} from '@/lib/washi-theme';

interface CardWallViewProps {
  items: CollectionItemDto[];
  isAdmin: boolean;
  selectedIds: Set<number>;
  onToggleSelect: (id: number) => void;
  onOpenDetail: (item: CollectionItemDto) => void;
}

function getAuthorDisplay(item: CollectionItemDto): string {
  if (item.authorUsername) return `@${item.authorUsername.replace(/^@/, '')}`;
  if (item.authorName) return item.authorName;
  if (item.domain) return item.domain;
  return item.platform.toUpperCase();
}

export function CardWallView({
  items,
  isAdmin,
  selectedIds,
  onToggleSelect,
  onOpenDetail,
}: CardWallViewProps) {
  return (
    <div className="stationery-card-grid">
      {items.map((item) => {
        const isSelected = selectedIds.has(item.id);
        const swatch = getWashiSwatch(item.categorySlug);
        const dateStamp = formatShortDate(
          item.collectedAt ?? item.postCreatedAt
        );
        const authorLabel = getAuthorDisplay(item);
        const isPrivate =
          item.mode === 'admin' && item.visibility === 'private';
        const isStarred = item.mode === 'admin' && item.isStarred;
        const selectedOutline = isSelected
          ? 'outline-2 outline-[#B84A39] outline-offset-2'
          : '';

        /* ====================================================================
           1. 拍立得相紙卡 (archetype: visual — Instagram 圖影)
           不等寬相紙框（上左右 12px，底部寬留白 52px），零旋轉，零負 z-index 黑塊
           ==================================================================== */
        if (item.contentArchetype === 'visual') {
          const hasPrivateThumb =
            item.mode === 'admin' && Boolean(item.thumbnailUrl);
          const polaroidCaption =
            item.title.trim() ||
            item.summary.split(/[。！？\n]/)[0]?.trim() ||
            `${item.categoryName}藏品`;

          return (
            <article
              key={item.id}
              className={`polaroid-card stationery-card-lift relative ${selectedOutline}`}
            >
              {/* 顯影相框 (固定 4:5 比例，零 CLS) */}
              <div
                className="relative w-full overflow-hidden rounded-[2px] bg-[#EFE7D8]"
                style={{ aspectRatio: '4 / 5' }}
              >
                <button
                  type="button"
                  onClick={() => onOpenDetail(item)}
                  className="block h-full w-full cursor-pointer text-left"
                >
                  {hasPrivateThumb && item.thumbnailUrl ? (
                    <img
                      src={item.thumbnailUrl}
                      alt={polaroidCaption}
                      loading="lazy"
                      className="h-full w-full object-cover transition-opacity duration-300"
                    />
                  ) : (
                    /* Public 模式（或待補圖）：暖米漸層凸版印刷藏書票 (Curated Plate) */
                    <div className="curated-plate flex h-full w-full flex-col justify-between p-4 text-[#2C221E]">
                      <div className="flex items-center justify-between gap-2 border-b border-[#8F7E72]/25 pb-2">
                        <span className="font-mono-code text-[10.5px] font-semibold tracking-wider text-[#B84A39] uppercase">
                          {item.platform === 'instagram'
                            ? 'IG · ARCHIVE'
                            : `${item.platform} · ARCHIVE`}
                        </span>
                        <span className="inline-flex items-center gap-1 text-[11px] font-medium text-[#68584D]">
                          <span
                            className="h-2 w-2 rounded-full"
                            style={{ backgroundColor: swatch.dot }}
                          />
                          {item.categoryName}
                        </span>
                      </div>

                      <div className="my-auto py-3 text-center">
                        <span
                          aria-hidden="true"
                          className="font-serif-editorial block text-xl leading-none text-[#B84A39]/55"
                        >
                          ❝
                        </span>
                        <p className="font-serif-editorial mt-1.5 line-clamp-5 px-1 text-[13.5px] leading-relaxed font-semibold text-[#2C221E]">
                          {item.summary ||
                            item.title ||
                            '精選視覺策展藏書 · 點擊翻閱摘要筆記'}
                        </p>
                      </div>

                      <div className="flex items-center justify-between border-t border-[#8F7E72]/25 pt-2 text-[10.5px] text-[#8F7E72]">
                        <span className="font-mono-code truncate">
                          {authorLabel}
                        </span>
                        <span className="font-mono-code shrink-0">
                          {item.mode === 'public' ? 'EX·LIBRIS' : 'NO·THUMB'}
                        </span>
                      </div>
                    </div>
                  )}
                </button>

                {/* 管理員勾選框 */}
                {isAdmin && (
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onToggleSelect(item.id);
                    }}
                    aria-label="勾選此拍立得藏書"
                    className="absolute top-2 left-2 rounded bg-[#2C221E]/70 p-1 text-[#FAF6EE] backdrop-blur-xs transition hover:bg-[#2C221E]"
                  >
                    {isSelected ? (
                      <CheckSquare className="h-3.5 w-3.5 text-[#F5DBA2]" />
                    ) : (
                      <Square className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}

                {/* 私密 / 星號標記 */}
                {(isPrivate || isStarred) && (
                  <div className="pointer-events-none absolute top-2 right-2 flex items-center gap-1">
                    {isPrivate && (
                      <span className="inline-flex items-center gap-0.5 rounded bg-[#2C221E]/80 px-1.5 py-0.5 text-[10px] font-medium text-[#F5DBA2]">
                        <Lock className="h-2.5 w-2.5" />
                        私密
                      </span>
                    )}
                    {isStarred && (
                      <span className="rounded bg-[#2C221E]/80 p-1 text-[#F5DBA2]">
                        <Star className="h-2.5 w-2.5 fill-[#F5DBA2]" />
                      </span>
                    )}
                  </div>
                )}

                {/* 多圖代表縮圖誠實標示 */}
                {item.isRepresentativeOnly && item.mediaCount > 1 && (
                  <span className="font-mono-code pointer-events-none absolute right-2 bottom-2 inline-flex items-center gap-1 rounded bg-[#2C221E]/75 px-2 py-0.5 text-[10px] text-[#FAF6EE] backdrop-blur-xs">
                    <Layers className="h-2.5 w-2.5" />
                    1/{item.mediaCount}
                  </span>
                )}
              </div>

              {/* 拍立得底部 52px 寬留白標題與日期區 */}
              <button
                type="button"
                onClick={() => onOpenDetail(item)}
                className="flex min-h-[40px] w-full cursor-pointer items-end justify-between gap-2 pt-3 text-left"
              >
                <h3 className="font-serif-editorial truncate text-[13.5px] font-bold text-[#2C221E]">
                  {polaroidCaption}
                </h3>
                <time className="font-mono-code shrink-0 text-[11px] text-[#8F7E72]">
                  {dateStamp}
                </time>
              </button>
            </article>
          );
        }

        /* ====================================================================
           2. 圖書館目錄索引卡 (archetype: microblog — Threads / X 串文)
           頂部 5px 印泥紅橫條 + 28px 淡藍橫線筆記格紋 + 完整展開 AI 摘要
           ==================================================================== */
        if (item.contentArchetype === 'microblog') {
          const cardHeading =
            item.title.trim() || `${authorLabel} · ${item.categoryName}`;

          return (
            <article
              key={item.id}
              className={`index-card stationery-card-lift ${selectedOutline}`}
            >
              <div className="index-card-top-bar" />

              <div className="p-4">
                {/* 頂部平台＋串文數膠囊與日期 */}
                <div className="flex items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-1.5">
                    {isAdmin && (
                      <button
                        type="button"
                        onClick={() => onToggleSelect(item.id)}
                        aria-label="勾選此索引卡"
                        className="text-[#8F7E72] hover:text-[#2C221E]"
                      >
                        {isSelected ? (
                          <CheckSquare className="h-3.5 w-3.5 text-[#B84A39]" />
                        ) : (
                          <Square className="h-3.5 w-3.5" />
                        )}
                      </button>
                    )}

                    <span className="font-mono-code inline-flex items-center gap-1 rounded-full border border-[#B84A39]/35 bg-[#FAF6EE]/95 px-2.5 py-0.5 text-[10.5px] font-semibold text-[#B84A39] uppercase">
                      {item.platform}
                      {item.threadParts > 1 && (
                        <>
                          <span>·</span>
                          <MessageSquare className="h-2.5 w-2.5" />
                          <span>{item.threadParts} 則串文</span>
                        </>
                      )}
                    </span>

                    {isPrivate && (
                      <span className="inline-flex items-center gap-0.5 rounded-full bg-[#F5DBA2]/60 px-2 py-0.5 text-[10px] font-medium text-[#84581B]">
                        <Lock className="h-2.5 w-2.5" />
                        私密
                      </span>
                    )}
                    {isStarred && (
                      <Star className="h-3 w-3 fill-[#C88A24] text-[#966624]" />
                    )}
                  </div>

                  <time className="font-mono-code shrink-0 text-[11px] text-[#8F7E72]">
                    {dateStamp}
                  </time>
                </div>

                {/* 中央宋體標題與完整展開 AI 繁中核心摘要 */}
                <button
                  type="button"
                  onClick={() => onOpenDetail(item)}
                  className="mt-3 block w-full cursor-pointer text-left"
                >
                  <h3 className="font-serif-editorial text-[15px] leading-snug font-bold text-[#2C221E] transition-colors hover:text-[#B84A39]">
                    {cardHeading}
                  </h3>

                  <p className="mt-2.5 whitespace-pre-line text-[13px] leading-[1.75] text-[#68584D]">
                    {item.summary || '（尚無 AI 摘要，點擊翻閱詳情）'}
                  </p>
                </button>

                {/* 底部和紙分類色點與作者標記 */}
                <div className="mt-4 flex items-center justify-between gap-2 border-t border-[#8F7E72]/22 pt-2.5 text-[11px] text-[#8F7E72]">
                  <span className="inline-flex items-center gap-1.5 font-medium text-[#2C221E]">
                    <span
                      className="h-2 w-2 rounded-full"
                      style={{ backgroundColor: swatch.dot }}
                    />
                    <span className="font-serif-editorial">
                      {item.categoryName}
                    </span>
                  </span>
                  <span className="font-mono-code truncate">{authorLabel}</span>
                </div>
              </div>
            </article>
          );
        }

        /* ====================================================================
           3. 牛皮紙打孔書籤卡 (archetype: article / video / repo — Blog / YouTube / Web)
           牛皮紙顆粒材質 + 頂部中央 12px 穿透打孔洞 + 網域／時長／閱讀時間
           ==================================================================== */
        const durationText = formatDurationBadge(
          item.platformBadges.durationSec
        );
        const readingTimeText = item.platformBadges.readingTimeMin
          ? `${item.platformBadges.readingTimeMin} min`
          : null;
        const starsText =
          typeof item.platformBadges.stars === 'number'
            ? `★ ${item.platformBadges.stars}`
            : null;
        const metaBadge = durationText ?? readingTimeText ?? starsText;
        const domainDisplay = item.domain || item.platform;
        const isOgClipped =
          item.mode === 'admin' &&
          (item.aiStatus === 'pending' || item.aiStatus === 'basic_done') &&
          item.ingestSource !== 'muse';

        return (
          <article
            key={item.id}
            className={`kraft-bookmark-card stationery-card-lift p-4 pt-3.5 ${selectedOutline}`}
          >
            {/* 頂部穿透式 12px 圓形打孔洞與兩側管理員標記 */}
            <div className="relative mb-3 flex items-center justify-between">
              <div className="flex items-center gap-1.5">
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => onToggleSelect(item.id)}
                    aria-label="勾選此牛皮紙書籤"
                    className="text-[#68584D] hover:text-[#2C221E]"
                  >
                    {isSelected ? (
                      <CheckSquare className="h-3.5 w-3.5 text-[#B84A39]" />
                    ) : (
                      <Square className="h-3.5 w-3.5" />
                    )}
                  </button>
                )}
                {isOgClipped && (
                  <span className="font-mono-code rounded bg-[#2C221E] px-1.5 py-0.5 text-[10px] font-medium text-[#FAF6EE]">
                    OG 已入庫
                  </span>
                )}
              </div>

              <div
                aria-hidden="true"
                className="kraft-punch-hole mx-auto"
              />

              <div className="flex items-center gap-1">
                {isPrivate && (
                  <Lock className="h-3 w-3 text-[#84581B]" />
                )}
                {isStarred && (
                  <Star className="h-3 w-3 fill-[#966624] text-[#84581B]" />
                )}
              </div>
            </div>

            {/* 網域 + 閱讀時間／影片時長 + 日期 */}
            <div className="flex items-center justify-between gap-2 border-b border-[#7A5D3E]/25 pb-2 text-[11px]">
              <div className="font-mono-code flex min-w-0 items-center gap-1.5 font-medium text-[#2C221E]">
                <span className="truncate">{domainDisplay}</span>
                {metaBadge && (
                  <span className="inline-flex shrink-0 items-center gap-0.5 rounded bg-[#FAF6EE]/65 px-1.5 py-0.5 text-[10px] text-[#68584D]">
                    <Clock className="h-2.5 w-2.5" />
                    {metaBadge}
                  </span>
                )}
              </div>
              <time className="font-mono-code shrink-0 text-[#68584D]">
                {dateStamp}
              </time>
            </div>

            {/* 宋體主標題與 AI 繁中摘要 */}
            <button
              type="button"
              onClick={() => onOpenDetail(item)}
              className="mt-3 block w-full cursor-pointer text-left"
            >
              <h3 className="font-serif-editorial text-[15.5px] leading-snug font-bold text-[#2C221E] transition-colors hover:text-[#B84A39]">
                {item.title || domainDisplay}
              </h3>

              <p className="mt-2 line-clamp-4 text-[13px] leading-[1.7] text-[#2C221E]/85">
                {item.summary || '（點擊開啟活頁抽屜查閱書籤摘要與原始連結）'}
              </p>
            </button>

            {/* 底部主題分類印記 */}
            <div className="mt-3.5 flex items-center justify-between gap-2 border-t border-[#7A5D3E]/22 pt-2.5 text-[11px]">
              <span className="inline-flex items-center gap-1.5 font-medium text-[#2C221E]">
                <span
                  className="h-2 w-2 rounded-full ring-1 ring-white/50"
                  style={{ backgroundColor: swatch.dot }}
                />
                <span className="font-serif-editorial">{item.categoryName}</span>
              </span>
              <span className="font-mono-code text-[10.5px] text-[#68584D] uppercase">
                {item.contentArchetype}
              </span>
            </div>
          </article>
        );
      })}
    </div>
  );
}
