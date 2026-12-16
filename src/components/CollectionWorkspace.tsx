'use client';

import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronLeft,
  ChevronRight,
  Database,
  Loader2,
  LogOut,
  Paperclip,
  Search,
  SlidersHorizontal,
  X,
} from 'lucide-react';
import { quickAddUrlAction } from '@/actions/collection-actions';
import type { ItemStatus, VisibilityMode } from '@/db/schema';
import type {
  ArchetypeFilter,
  CollectionFeedFilters,
  CollectionFeedResult,
  CollectionItemDto,
} from '@/lib/search';
import { BulkActionBar } from './BulkActionBar';
import { CardWallView } from './CardWallView';
import { DailyReviewBanner } from './DailyReviewBanner';
import { FilterBar } from './FilterBar';
import { ItemDetailDrawer } from './ItemDetailDrawer';
import { ListView } from './ListView';
import { PlatformTabs } from './PlatformTabs';
import { QuickAddUrlModal } from './QuickAddUrlModal';

interface CollectionWorkspaceProps {
  feed: CollectionFeedResult;
  adminEmail: string | null;
  hasAdminSession: boolean;
  previewPublic: boolean;
  initialFilters: Required<
    Pick<
      CollectionFeedFilters,
      | 'platform'
      | 'archetype'
      | 'categorySlug'
      | 'tag'
      | 'q'
      | 'sortBy'
      | 'status'
      | 'visibility'
      | 'starredOnly'
      | 'viewMode'
    >
  >;
}

export function CollectionWorkspace({
  feed,
  adminEmail,
  hasAdminSession,
  previewPublic,
  initialFilters,
}: CollectionWorkspaceProps) {
  const router = useRouter();
  const [, startNavTransition] = useTransition();
  const [isClipping, startClipTransition] = useTransition();

  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [activeItem, setActiveItem] = useState<CollectionItemDto | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  // 全域即時搜尋輸入框狀態
  const [searchText, setSearchText] = useState(initialFilters.q);
  const lastCommittedQueryRef = useRef(initialFilters.q);

  // Admin 專屬牛皮紙快速剪貼條狀態
  const [clipUrl, setClipUrl] = useState('');
  const [clipMessage, setClipMessage] = useState<string | null>(null);

  useEffect(() => {
    setSearchText(initialFilters.q);
    lastCommittedQueryRef.current = initialFilters.q;
  }, [initialFilters.q]);

  // 當 feed 更新（例如切換公開預覽／私密書房或編輯儲存後）同步更新開啟中的抽屜項目
  useEffect(() => {
    if (!activeItem) return;
    const refreshed = feed.items.find((it) => it.id === activeItem.id);
    if (refreshed) {
      setActiveItem(refreshed);
    } else if (!feed.isAdmin && activeItem.mode === 'admin' && activeItem.visibility === 'private') {
      setActiveItem(null);
    }
  }, [feed.items, feed.isAdmin, activeItem]);

  function buildQueryUrl(
    patch: Partial<typeof initialFilters & { page?: number; previewPublic?: boolean }>
  ): string {
    const nextPreviewPublic =
      patch.previewPublic !== undefined ? patch.previewPublic : previewPublic;
    const merged = {
      ...initialFilters,
      page: patch.page ?? 1,
      ...patch,
    };

    const sp = new URLSearchParams();
    if (nextPreviewPublic) sp.set('preview', 'public');
    if (merged.platform && merged.platform !== 'all') {
      sp.set('platform', merged.platform);
    }
    if (merged.archetype && merged.archetype !== 'all') {
      sp.set('archetype', merged.archetype);
    }
    if (merged.categorySlug && merged.categorySlug !== 'all') {
      sp.set('category', merged.categorySlug);
    }
    if (merged.tag) sp.set('tag', merged.tag);
    if (merged.q) sp.set('q', merged.q);
    if (merged.sortBy !== 'collected') sp.set('sort', merged.sortBy);
    if (merged.status && merged.status !== 'all') sp.set('status', merged.status);
    if (merged.visibility && merged.visibility !== 'all') {
      sp.set('visibility', merged.visibility);
    }
    if (merged.starredOnly) sp.set('starred', '1');
    if (merged.viewMode && merged.viewMode !== 'wall') {
      sp.set('view', merged.viewMode);
    }
    if (merged.page > 1) sp.set('page', String(merged.page));

    const qs = sp.toString();
    return qs ? `/?${qs}` : '/';
  }

  function navigateWithParams(
    patch: Partial<typeof initialFilters & { page?: number; previewPublic?: boolean }>,
    replace = false
  ) {
    const targetUrl = buildQueryUrl(patch);
    startNavTransition(() => {
      if (replace) {
        router.replace(targetUrl, { scroll: false });
      } else {
        router.push(targetUrl, { scroll: false });
      }
    });
  }

  // 即時模糊搜尋（無需按 Enter）：輸入停頓 260ms 自動觸發後端 pg_trgm 查詢，同時前端即時預篩
  useEffect(() => {
    const trimmed = searchText.trim();
    if (trimmed === lastCommittedQueryRef.current) return;

    const timer = window.setTimeout(() => {
      lastCommittedQueryRef.current = trimmed;
      navigateWithParams({ q: trimmed, page: 1 }, true);
    }, 260);

    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [searchText]);

  // 前端即時模糊過濾（在伺服器 Transition 返回前提供零延遲回饋）
  const visibleItems = useMemo(() => {
    const needle = searchText.trim().toLowerCase();
    if (!needle || needle === initialFilters.q.trim().toLowerCase()) {
      return feed.items;
    }
    return feed.items.filter((it) => {
      const haystack = [
        it.title,
        it.summary,
        it.categoryName,
        it.categorySlug,
        it.domain,
        it.authorUsername,
        it.authorName,
        ...it.tags,
      ]
        .join(' ')
        .toLowerCase();
      return haystack.includes(needle);
    });
  }, [feed.items, searchText, initialFilters.q]);

  const totalPages = Math.max(1, Math.ceil(feed.totalCount / feed.pageSize));
  const totalAllCategoriesCount = useMemo(
    () => feed.platforms.reduce((acc, p) => acc + p.count, 0),
    [feed.platforms]
  );

  function handleToggleSelect(id: number) {
    setSelectedIds((prev) => {
      const next = new Set(prev);
      if (next.has(id)) {
        next.delete(id);
      } else {
        next.add(id);
      }
      return next;
    });
  }

  // 5. 雙軌模式切換鈕行為：
  // - 已驗證管理員：一鍵在「私密書房 (Admin)」與「公開書架 (Public 預覽)」間切換，嚴格重跑伺服器端 DTO 隔離
  // - 未登入訪客：點擊前往 /login 管理員白名單驗證（絕不在前端偽造 Admin 權限）
  function handleModeCapsuleClick() {
    if (!hasAdminSession) {
      router.push('/login');
      return;
    }
    const nextPreview = !previewPublic;
    if (nextPreview) {
      setSelectedIds(new Set());
      if (
        activeItem &&
        activeItem.mode === 'admin' &&
        activeItem.visibility === 'private'
      ) {
        setActiveItem(null);
      } else if (activeItem && activeItem.mode === 'admin') {
        setActiveItem({
          ...activeItem,
          mode: 'public',
          thumbnailUrl: null,
        });
      }
    }
    navigateWithParams({ previewPublic: nextPreview, page: 1 });
  }

  async function handleLogout() {
    await fetch('/api/auth/session', { method: 'DELETE' });
    setSelectedIds(new Set());
    if (
      activeItem &&
      activeItem.mode === 'admin' &&
      activeItem.visibility === 'private'
    ) {
      setActiveItem(null);
    }
    router.push('/');
    router.refresh();
  }

  // 4.2 Admin 專屬牛皮紙快速剪貼條送出（支援 Enter 與點擊按鈕）
  function handleQuickClipSubmit(e: React.FormEvent) {
    e.preventDefault();
    const trimmedUrl = clipUrl.trim();
    if (!trimmedUrl || !feed.isAdmin) return;

    let hostnameLabel = '新書籤';
    try {
      hostnameLabel = new URL(trimmedUrl).hostname.replace(/^www\./, '');
    } catch {
      // 交由後端驗證回報錯誤
    }

    const targetCategory =
      initialFilters.categorySlug && initialFilters.categorySlug !== 'all'
        ? initialFilters.categorySlug
        : (feed.categories[0]?.slug ?? 'ai-agent-devtools');

    setClipMessage(null);
    startClipTransition(async () => {
      const res = await quickAddUrlAction({
        url: trimmedUrl,
        categorySlug: targetCategory,
        visibility: 'public',
      });

      if (!res.ok) {
        setClipMessage(`⚠️ ${res.error ?? '剪貼入庫失敗'}`);
        return;
      }

      setClipUrl('');
      setClipMessage(`✓ OG 已入庫（${hostnameLabel}）`);
      router.refresh();
    });
  }

  return (
    <>
      {/* 4.1 頂部 2px 拉絲黃銅權限光帶 (.brass-top-rail) */}
      <div
        aria-hidden="true"
        data-admin={feed.isAdmin ? 'true' : 'false'}
        className="brass-top-rail"
      />

      <div className="desk-stage min-h-screen">
        <div className="tomoe-notebook pb-12">
          {/* 4.1 右上角燕尾絲帶書籤 (.ribbon-bookmark) */}
          <div
            aria-hidden="true"
            data-admin={feed.isAdmin ? 'true' : 'false'}
            className="ribbon-bookmark"
          >
            {feed.isAdmin ? '書房' : '公開'}
          </div>

          <div className="px-4 pt-6 sm:px-8 sm:pt-8">
            {/* 4.1 頂部品牌識別與全域搜尋／雙軌模式切換列 */}
            <header className="flex flex-col gap-4 border-b border-[#8F7E72]/28 pb-5 pr-10 lg:flex-row lg:items-center lg:justify-between lg:pr-14">
              {/* 左側品牌識別區 */}
              <div className="flex items-center gap-3.5">
                <Link
                  href="/"
                  aria-label="LikeStash 首頁"
                  className="brass-brand-badge flex shrink-0 items-center justify-center"
                >
                  <span className="font-serif-editorial text-2xl font-bold leading-none text-[#2C221E]">
                    L
                  </span>
                </Link>

                <div className="min-w-0">
                  <div className="flex flex-wrap items-center gap-2">
                    <Link
                      href="/"
                      className="font-serif-editorial text-2xl font-bold tracking-tight text-[#2C221E]"
                    >
                      LikeStash
                    </Link>
                    <span className="font-mono-code rounded border border-[#B84A39]/55 bg-[#B84A39]/8 px-1.5 py-0.5 text-[10.5px] font-semibold tracking-wider text-[#B84A39]">
                      EX·LIBRIS
                    </span>
                  </div>
                  <p className="mt-0.5 truncate text-xs text-[#68584D]">
                    陽光胡桃木書桌上的跨平台個人知識收藏與策展手帳
                  </p>
                </div>
              </div>

              {/* 右側全域搜尋膠囊與雙軌模式切換鈕 */}
              <div className="flex flex-wrap items-center gap-2.5">
                <form
                  onSubmit={(e) => {
                    e.preventDefault();
                    const trimmed = searchText.trim();
                    lastCommittedQueryRef.current = trimmed;
                    navigateWithParams({ q: trimmed, page: 1 });
                  }}
                  className="relative min-w-[230px] flex-1 sm:w-72 sm:flex-initial"
                >
                  <Search className="pointer-events-none absolute top-1/2 left-3.5 h-3.5 w-3.5 -translate-y-1/2 text-[#8F7E72]" />
                  <input
                    type="search"
                    value={searchText}
                    onChange={(e) => setSearchText(e.target.value)}
                    placeholder={
                      feed.isAdmin
                        ? '搜尋標題、摘要、全文、OCR、網域...'
                        : '搜尋標題、策展摘要、分類、網域...'
                    }
                    aria-label="全域模糊搜尋"
                    className="search-capsule-input w-full py-2 pr-8 pl-9 text-xs"
                  />
                  {searchText && (
                    <button
                      type="button"
                      onClick={() => {
                        setSearchText('');
                        lastCommittedQueryRef.current = '';
                        navigateWithParams({ q: '', page: 1 });
                      }}
                      aria-label="清除搜尋關鍵字"
                      className="absolute top-1/2 right-2.5 -translate-y-1/2 rounded-full p-0.5 text-[#8F7E72] hover:text-[#B84A39]"
                    >
                      <X className="h-3.5 w-3.5" />
                    </button>
                  )}
                </form>

                {/* 雙軌模式切換膠囊 */}
                <button
                  type="button"
                  onClick={handleModeCapsuleClick}
                  title={
                    hasAdminSession
                      ? feed.isAdmin
                        ? `管理員已登入${adminEmail ? ` (${adminEmail})` : ''} · 點擊切換為公開書架預覽視角`
                        : '目前為公開書架預覽視角 · 點擊返回私密書房'
                      : '目前為公開書架展示模式 · 點擊前往管理員登入以開啟私密書房'
                  }
                  className={`inline-flex cursor-pointer items-center gap-2 rounded-full border px-3.5 py-2 text-xs font-medium transition ${
                    feed.isAdmin
                      ? 'border-[#B5843C]/65 bg-[#F2E8D7] text-[#2C221E] shadow-xs hover:border-[#966624]'
                      : 'border-[#8F7E72]/40 bg-[#FAF6EE]/95 text-[#2C221E] shadow-xs hover:border-[#B84A39]/60'
                  }`}
                >
                  <span
                    aria-hidden="true"
                    className="h-[9px] w-[9px] shrink-0 rounded-full transition-colors"
                    style={{
                      backgroundColor: feed.isAdmin ? '#C88A24' : '#2E8B57',
                      boxShadow: feed.isAdmin
                        ? '0 0 0 3px rgba(200, 138, 36, 0.20)'
                        : '0 0 0 3px rgba(46, 139, 87, 0.18)',
                    }}
                  />
                  <span>
                    {feed.isAdmin
                      ? '私密書房（Admin）'
                      : '公開書架（Public）'}
                  </span>
                </button>

                {hasAdminSession && (
                  <button
                    type="button"
                    onClick={handleLogout}
                    title="登出管理員工作階段"
                    aria-label="登出管理員工作階段"
                    className="inline-flex items-center gap-1 rounded-full border border-[#8F7E72]/35 bg-[#FAF6EE]/80 px-2.5 py-2 text-xs text-[#68584D] transition hover:border-[#B84A39]/55 hover:text-[#B84A39]"
                  >
                    <LogOut className="h-3.5 w-3.5" />
                    <span className="hidden sm:inline">登出</span>
                  </button>
                )}
              </div>
            </header>

            {/* 4.2 Admin 專屬牛皮紙快速剪貼條 (Quick-Clip Bar) */}
            {feed.isAdmin && (
              <section
                aria-label="牛皮紙快速剪貼入冊"
                className="kraft-surface mt-4 rounded-xl px-3.5 py-2.5 sm:px-4"
              >
                <form
                  onSubmit={handleQuickClipSubmit}
                  className="flex flex-col gap-2 sm:flex-row sm:items-center"
                >
                  <span className="font-serif-editorial inline-flex shrink-0 items-center gap-1.5 text-xs font-bold text-[#2C221E]">
                    <Paperclip className="h-3.5 w-3.5 text-[#84581B]" />
                    📎 剪貼入冊
                  </span>

                  <input
                    type="url"
                    required
                    value={clipUrl}
                    onChange={(e) => setClipUrl(e.target.value)}
                    placeholder="貼上 Blog、YouTube、X、GitHub 或任意網頁網址，按 Enter 秒抓 OG 入冊..."
                    aria-label="快速剪貼網址輸入框"
                    className="min-w-0 flex-1 rounded-lg border border-[#7A5D3E]/35 bg-[#FAF6EE]/92 px-3 py-1.5 text-xs text-[#2C221E] placeholder:text-[#8F7E72] focus:border-[#2C221E] focus:bg-white focus:outline-none"
                  />

                  <div className="flex items-center gap-2">
                    <button
                      type="submit"
                      disabled={isClipping || !clipUrl.trim()}
                      className="inline-flex shrink-0 cursor-pointer items-center gap-1.5 rounded-lg bg-[#2C221E] px-3.5 py-1.5 text-xs font-semibold text-[#FAF6EE] shadow-xs transition hover:bg-[#3E302A] active:translate-y-px disabled:opacity-50"
                    >
                      {isClipping && (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      )}
                      {isClipping ? '抓取中...' : '秒抓入庫'}
                    </button>

                    <button
                      type="button"
                      onClick={() => setQuickAddOpen(true)}
                      title="開啟進階入冊視窗（自訂私密筆記與標籤）"
                      className="inline-flex shrink-0 items-center gap-1 rounded-lg border border-[#2C221E]/25 bg-[#FAF6EE]/55 px-2.5 py-1.5 text-xs font-medium text-[#2C221E] transition hover:bg-[#FAF6EE]/90"
                    >
                      <SlidersHorizontal className="h-3.5 w-3.5" />
                      <span className="hidden md:inline">進階</span>
                    </button>
                  </div>
                </form>

                {clipMessage && (
                  <div className="font-mono-code mt-1.5 text-[11px] text-[#2C221E]">
                    {clipMessage}
                  </div>
                )}
              </section>
            )}

            {/* 主內容手帳頁面 */}
            <main className="mt-5 space-y-5">
              {!feed.dbReady && (
                <div className="flex items-start gap-3 rounded-xl border border-[#B5843C]/45 bg-[#F2E8D7]/90 p-3.5 text-xs leading-relaxed text-[#2C221E]">
                  <Database className="mt-0.5 h-4 w-4 shrink-0 text-[#966624]" />
                  <div>
                    <strong>資料庫連線待啟用：</strong>尚未設定{' '}
                    <code className="font-mono-code">DATABASE_URL</code>{' '}
                    環境變數。目前手帳已載入預設分類和紙索引，配置 Neon PostgreSQL
                    並執行 <code className="font-mono-code">pnpm db:migrate</code>{' '}
                    後即可接收 Meta Muse 同步藏書。
                  </div>
                </div>
              )}

              {feed.isAdmin && feed.dailyReviewItems.length > 0 && (
                <DailyReviewBanner
                  items={feed.dailyReviewItems}
                  onSelectItem={(it) => setActiveItem(it)}
                />
              )}

              {/* 4.3 和紙分類便利貼列 */}
              <FilterBar
                isAdmin={feed.isAdmin}
                categories={feed.categories}
                totalAllCount={totalAllCategoriesCount}
                topTags={feed.topTags}
                activeCategorySlug={initialFilters.categorySlug}
                activeTag={initialFilters.tag}
                hasSearchQuery={Boolean(searchText.trim())}
                sortBy={initialFilters.sortBy}
                status={initialFilters.status}
                visibility={initialFilters.visibility}
                starredOnly={initialFilters.starredOnly}
                onSelectCategory={(categorySlug) =>
                  navigateWithParams({ categorySlug, page: 1 })
                }
                onSelectTag={(tag) => navigateWithParams({ tag, page: 1 })}
                onChangeSort={(sortBy) => navigateWithParams({ sortBy, page: 1 })}
                onChangeStatus={(status: ItemStatus | 'all') =>
                  navigateWithParams({ status, page: 1 })
                }
                onChangeVisibility={(visibility: VisibilityMode | 'all') =>
                  navigateWithParams({ visibility, page: 1 })
                }
                onToggleStarred={() =>
                  navigateWithParams({
                    starredOnly: !initialFilters.starredOnly,
                    page: 1,
                  })
                }
                onResetFilters={() => {
                  setSearchText('');
                  lastCommittedQueryRef.current = '';
                  navigateWithParams({
                    categorySlug: 'all',
                    archetype: 'all',
                    platform: 'all',
                    tag: '',
                    q: '',
                    status: 'all',
                    visibility: 'all',
                    starredOnly: false,
                    page: 1,
                  });
                }}
              />

              {/* 4.4 文具型態篩選列與來源平台切換 */}
              <PlatformTabs
                activePlatform={initialFilters.platform}
                activeArchetype={initialFilters.archetype}
                viewMode={initialFilters.viewMode}
                platforms={feed.platforms}
                totalCount={totalAllCategoriesCount}
                onSelectPlatform={(platform) =>
                  navigateWithParams({ platform, page: 1 })
                }
                onSelectArchetype={(archetype: ArchetypeFilter) =>
                  navigateWithParams({ archetype, page: 1 })
                }
                onChangeViewMode={(viewMode) =>
                  navigateWithParams({ viewMode })
                }
              />

              {/* 結果統計列 */}
              <div className="flex items-center justify-between text-xs text-[#68584D]">
                <span>
                  書頁共收錄{' '}
                  <strong className="font-mono-code text-[#2C221E]">
                    {visibleItems.length !== feed.items.length
                      ? `${visibleItems.length} / ${feed.totalCount}`
                      : feed.totalCount}
                  </strong>{' '}
                  則{feed.isAdmin ? '私密與公開藏書' : '公開策展藏書'}
                </span>
                {totalPages > 1 && (
                  <span className="font-mono-code">
                    PAGE {feed.page} / {totalPages}
                  </span>
                )}
              </div>

              {/* 4.5 知識卡片牆 / 書目清冊 / 空狀態提示 */}
              {visibleItems.length === 0 ? (
                <div className="rounded-xl border border-dashed border-[#8F7E72]/45 bg-[#F2E8D7]/45 px-6 py-16 text-center">
                  <p className="font-serif-editorial text-base font-bold text-[#2C221E]">
                    目前篩選條件下沒有符合的收藏條目
                  </p>
                  <p className="mt-1.5 text-xs text-[#68584D]">
                    請嘗試清除搜尋關鍵字、切換上方和紙分類便利貼，或於私密書房使用「📎
                    剪貼入冊」新增網址。
                  </p>
                </div>
              ) : initialFilters.viewMode === 'wall' ? (
                <CardWallView
                  items={visibleItems}
                  isAdmin={feed.isAdmin}
                  selectedIds={selectedIds}
                  onToggleSelect={handleToggleSelect}
                  onOpenDetail={(it) => setActiveItem(it)}
                />
              ) : (
                <ListView
                  items={visibleItems}
                  isAdmin={feed.isAdmin}
                  selectedIds={selectedIds}
                  onToggleSelect={handleToggleSelect}
                  onOpenDetail={(it) => setActiveItem(it)}
                  onClickTag={(tag) => navigateWithParams({ tag, page: 1 })}
                />
              )}

              {/* 分頁導覽 */}
              {totalPages > 1 && (
                <div className="flex items-center justify-center gap-3 pt-4">
                  <button
                    type="button"
                    disabled={feed.page <= 1}
                    onClick={() => navigateWithParams({ page: feed.page - 1 })}
                    className="inline-flex items-center gap-1 rounded-full border border-[#8F7E72]/40 bg-[#FAF6EE] px-4 py-1.5 text-xs font-medium text-[#2C221E] transition hover:border-[#2C221E] disabled:opacity-40"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    上一頁
                  </button>
                  <span className="font-mono-code text-xs text-[#68584D]">
                    {feed.page} / {totalPages}
                  </span>
                  <button
                    type="button"
                    disabled={feed.page >= totalPages}
                    onClick={() => navigateWithParams({ page: feed.page + 1 })}
                    className="inline-flex items-center gap-1 rounded-full border border-[#8F7E72]/40 bg-[#FAF6EE] px-4 py-1.5 text-xs font-medium text-[#2C221E] transition hover:border-[#2C221E] disabled:opacity-40"
                  >
                    下一頁
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </main>
          </div>
        </div>
      </div>

      {feed.isAdmin && (
        <>
          <BulkActionBar
            selectedIds={selectedIds}
            categories={feed.categories}
            onClearSelection={() => setSelectedIds(new Set())}
          />
          <QuickAddUrlModal
            open={quickAddOpen}
            defaultCategorySlug={initialFilters.categorySlug}
            categories={feed.categories}
            onClose={() => setQuickAddOpen(false)}
          />
        </>
      )}

      {activeItem && (
        <ItemDetailDrawer
          key={`${activeItem.id}-${activeItem.mode}`}
          item={activeItem}
          categories={feed.categories}
          onClose={() => setActiveItem(null)}
        />
      )}
    </>
  );
}
