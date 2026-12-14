'use client';

import { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  ChevronLeft,
  ChevronRight,
  Database,
  Globe,
  LogIn,
  LogOut,
  Plus,
  ShieldCheck,
} from 'lucide-react';
import type {
  ContentArchetype,
  ItemStatus,
  VisibilityMode,
} from '@/db/schema';
import type {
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
  initialFilters,
}: CollectionWorkspaceProps) {
  const router = useRouter();
  const [selectedIds, setSelectedIds] = useState<Set<number>>(new Set());
  const [activeItem, setActiveItem] = useState<CollectionItemDto | null>(null);
  const [quickAddOpen, setQuickAddOpen] = useState(false);

  const totalPages = Math.max(1, Math.ceil(feed.totalCount / feed.pageSize));

  function navigateWithParams(
    patch: Partial<typeof initialFilters & { page?: number }>
  ) {
    const merged = {
      ...initialFilters,
      page: patch.page ?? 1,
      ...patch,
    };

    const sp = new URLSearchParams();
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
    if (merged.viewMode) sp.set('view', merged.viewMode);
    if (merged.page > 1) sp.set('page', String(merged.page));

    const qs = sp.toString();
    router.push(qs ? `/?${qs}` : '/');
  }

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

  async function handleLogout() {
    await fetch('/api/auth/session', { method: 'DELETE' });
    setSelectedIds(new Set());
    router.refresh();
  }

  return (
    <div className="min-h-screen pb-24">
      {/* 頂部導覽列：清楚呈現目前為公開策展展示模式或管理員私人模式 */}
      <header className="sticky top-0 z-30 border-b border-stone-200 bg-white/90 backdrop-blur-md dark:border-stone-800 dark:bg-stone-950/90">
        <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-3.5 sm:px-6">
          <div className="flex items-center gap-3">
            <Link href="/" className="flex items-center gap-2">
              <span className="flex h-8 w-8 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-rose-500 text-sm font-bold text-white shadow-xs">
                LS
              </span>
              <span className="text-lg font-bold tracking-tight">
                LikeStash
              </span>
            </Link>

            {feed.isAdmin ? (
              <span className="inline-flex items-center gap-1 rounded-full bg-violet-100 px-2.5 py-0.5 text-xs font-semibold text-violet-800 dark:bg-violet-950 dark:text-violet-300">
                <ShieldCheck className="h-3.5 w-3.5" />
                管理員私人模式
                {adminEmail ? ` (${adminEmail})` : ''}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 px-2.5 py-0.5 text-xs font-medium text-emerald-800 dark:bg-emerald-950/70 dark:text-emerald-300">
                <Globe className="h-3.5 w-3.5" />
                公開策展展示模式（已隔離私有圖影與長文）
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {feed.isAdmin ? (
              <>
                <button
                  type="button"
                  onClick={() => setQuickAddOpen(true)}
                  className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-3.5 py-1.5 text-xs font-semibold text-white transition hover:bg-violet-500"
                >
                  <Plus className="h-3.5 w-3.5" />
                  快速貼網址
                </button>
                <button
                  type="button"
                  onClick={handleLogout}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 px-3 py-1.5 text-xs font-medium text-stone-600 hover:bg-stone-100 dark:border-stone-800 dark:text-stone-300 dark:hover:bg-stone-900"
                >
                  <LogOut className="h-3.5 w-3.5" />
                  登出
                </button>
              </>
            ) : (
              <Link
                href="/login"
                className="inline-flex items-center gap-1.5 rounded-xl border border-stone-200 bg-white px-3.5 py-1.5 text-xs font-medium text-stone-700 transition hover:bg-stone-50 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-200 dark:hover:bg-stone-800"
              >
                <LogIn className="h-3.5 w-3.5" />
                管理員登入
              </Link>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-7xl space-y-6 px-4 pt-6 sm:px-6">
        {!feed.dbReady && (
          <div className="flex items-start gap-3 rounded-2xl border border-amber-200 bg-amber-50 p-4 text-xs leading-relaxed text-amber-900 dark:border-amber-900/60 dark:bg-amber-950/40 dark:text-amber-200">
            <Database className="mt-0.5 h-4 w-4 shrink-0" />
            <div>
              <strong>資料庫連線待啟用：</strong>尚未設定{' '}
              <code>DATABASE_URL</code> 環境變數。介面已以八大預設分類展示就緒，設定 Neon
              PostgreSQL 並執行 <code>pnpm db:migrate</code> 後即可接收 Meta Muse
              推送資料。
            </div>
          </div>
        )}

        {feed.isAdmin && feed.dailyReviewItems.length > 0 && (
          <DailyReviewBanner
            items={feed.dailyReviewItems}
            onSelectItem={(it) => setActiveItem(it)}
          />
        )}

        <PlatformTabs
          activePlatform={initialFilters.platform}
          activeArchetype={initialFilters.archetype}
          viewMode={initialFilters.viewMode}
          platforms={feed.platforms}
          totalCount={feed.platforms.reduce((acc, p) => acc + p.count, 0)}
          onSelectPlatform={(platform) => {
            // 智慧檢視預設（Spec §6.2 #1）：切換至 Instagram 預設卡片牆，其餘預設文字清單
            const smartView: 'wall' | 'list' =
              platform === 'instagram' ? 'wall' : 'list';
            navigateWithParams({ platform, viewMode: smartView });
          }}
          onSelectArchetype={(archetype: ContentArchetype | 'all') => {
            const smartView: 'wall' | 'list' =
              archetype === 'visual' ? 'wall' : initialFilters.viewMode;
            navigateWithParams({ archetype, viewMode: smartView });
          }}
          onChangeViewMode={(viewMode) => navigateWithParams({ viewMode })}
        />

        <FilterBar
          isAdmin={feed.isAdmin}
          categories={feed.categories}
          topTags={feed.topTags}
          activeCategorySlug={initialFilters.categorySlug}
          activeTag={initialFilters.tag}
          query={initialFilters.q}
          sortBy={initialFilters.sortBy}
          status={initialFilters.status}
          visibility={initialFilters.visibility}
          starredOnly={initialFilters.starredOnly}
          onSelectCategory={(categorySlug) =>
            navigateWithParams({ categorySlug })
          }
          onSelectTag={(tag) => navigateWithParams({ tag })}
          onSubmitQuery={(q) => navigateWithParams({ q })}
          onChangeSort={(sortBy) => navigateWithParams({ sortBy })}
          onChangeStatus={(status: ItemStatus | 'all') =>
            navigateWithParams({ status })
          }
          onChangeVisibility={(visibility: VisibilityMode | 'all') =>
            navigateWithParams({ visibility })
          }
          onToggleStarred={() =>
            navigateWithParams({ starredOnly: !initialFilters.starredOnly })
          }
          onResetFilters={() =>
            navigateWithParams({
              categorySlug: 'all',
              tag: '',
              q: '',
              status: 'all',
              visibility: 'all',
              starredOnly: false,
            })
          }
        />

        {/* 結果統計與內容區 */}
        <div className="flex items-center justify-between text-xs text-stone-500 dark:text-stone-400">
          <span>
            共找到 <strong>{feed.totalCount}</strong> 則
            {feed.isAdmin ? '收藏項目' : '公開策展知識'}
          </span>
          {totalPages > 1 && (
            <span>
              第 {feed.page} / {totalPages} 頁
            </span>
          )}
        </div>

        {feed.items.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-stone-300 bg-white/60 py-16 text-center dark:border-stone-800 dark:bg-stone-900/40">
            <p className="text-sm font-medium text-stone-600 dark:text-stone-300">
              目前篩選條件下尚無收藏項目
            </p>
            <p className="mt-1 text-xs text-stone-400">
              可等待 Meta Muse 排程推送 IG／Threads 內容，或登入管理員使用「快速貼網址」新增書籤。
            </p>
          </div>
        ) : initialFilters.viewMode === 'wall' ? (
          <CardWallView
            items={feed.items}
            isAdmin={feed.isAdmin}
            selectedIds={selectedIds}
            onToggleSelect={handleToggleSelect}
            onOpenDetail={(it) => setActiveItem(it)}
          />
        ) : (
          <ListView
            items={feed.items}
            isAdmin={feed.isAdmin}
            selectedIds={selectedIds}
            onToggleSelect={handleToggleSelect}
            onOpenDetail={(it) => setActiveItem(it)}
            onClickTag={(tag) => navigateWithParams({ tag })}
          />
        )}

        {/* 分頁導覽 */}
        {totalPages > 1 && (
          <div className="flex items-center justify-center gap-2 pt-4">
            <button
              type="button"
              disabled={feed.page <= 1}
              onClick={() => navigateWithParams({ page: feed.page - 1 })}
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-40 dark:border-stone-800 dark:bg-stone-900"
            >
              <ChevronLeft className="h-3.5 w-3.5" />
              上一頁
            </button>
            <button
              type="button"
              disabled={feed.page >= totalPages}
              onClick={() => navigateWithParams({ page: feed.page + 1 })}
              className="inline-flex items-center gap-1 rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs font-medium disabled:opacity-40 dark:border-stone-800 dark:bg-stone-900"
            >
              下一頁
              <ChevronRight className="h-3.5 w-3.5" />
            </button>
          </div>
        )}
      </main>

      {feed.isAdmin && (
        <>
          <BulkActionBar
            selectedIds={selectedIds}
            categories={feed.categories}
            onClearSelection={() => setSelectedIds(new Set())}
          />
          <QuickAddUrlModal
            open={quickAddOpen}
            categories={feed.categories}
            onClose={() => setQuickAddOpen(false)}
          />
        </>
      )}

      {activeItem && (
        <ItemDetailDrawer
          key={activeItem.id}
          item={activeItem}
          categories={feed.categories}
          onClose={() => setActiveItem(null)}
        />
      )}
    </div>
  );
}
