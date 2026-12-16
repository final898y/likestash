'use client';

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useTransition,
} from 'react';
import {
  ExternalLink,
  Globe,
  Info,
  Loader2,
  Lock,
  Save,
  ShieldCheck,
  Star,
  Unlock,
  X,
} from 'lucide-react';
import { updateItemAction } from '@/actions/collection-actions';
import type { ItemStatus, VisibilityMode } from '@/db/schema';
import type { CategorySummaryDto, CollectionItemDto } from '@/lib/search';
import { sanitizeExternalUrl } from '@/lib/url-normalizer';
import { formatShortDate, getWashiSwatch } from '@/lib/washi-theme';

interface LazyColdContent {
  contentFormat: 'plain' | 'markdown';
  rawText: string;
  rootText: string;
  caption: string;
  mediaSummary: string;
  transcript: string;
  transcriptTruncated: boolean;
  locationName: string;
  onScreenText: string[];
  savedCollections: string[];
  hashtags: string[];
  mentions: string[];
  extractedUrls: string[];
  extractedEntities: string[];
  extraPayload?: Record<string, unknown>;
}

type DrawerTabId = 'summary' | 'fulltext' | 'ocr' | 'metadata';

interface DrawerTabDef {
  id: DrawerTabId;
  label: string;
}

interface ItemDetailDrawerProps {
  item: CollectionItemDto;
  categories: CategorySummaryDto[];
  onClose: () => void;
}

export function ItemDetailDrawer({
  item,
  categories,
  onClose,
}: ItemDetailDrawerProps) {
  const headingId = useId();
  const dialogRef = useRef<HTMLDialogElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  const isAdminItem = item.mode === 'admin';
  const safeUrl = sanitizeExternalUrl(item.url);
  const swatch = getWashiSwatch(item.categorySlug);

  const [activeTab, setActiveTab] = useState<DrawerTabId>('summary');

  // 冷資料表與 1600px 預覽大圖（僅管理員透過 API Lazy Load，Public 模式絕不請求）
  const [loadingCold, setLoadingCold] = useState(isAdminItem);
  const [previewUrl, setPreviewUrl] = useState<string | null>(
    isAdminItem ? item.thumbnailUrl : null
  );
  const [coldContent, setColdContent] = useState<LazyColdContent | null>(null);

  // 管理員整理編輯表單狀態
  const [isPending, startTransition] = useTransition();
  const [categorySlug, setCategorySlug] = useState(item.categorySlug);
  const [visibility, setVisibility] = useState<VisibilityMode>(
    isAdminItem ? item.visibility : 'public'
  );
  const [status, setStatus] = useState<ItemStatus>(
    isAdminItem ? item.status : 'reference'
  );
  const [isStarred, setIsStarred] = useState(
    isAdminItem ? item.isStarred : false
  );
  const [isUserLocked, setIsUserLocked] = useState(
    isAdminItem ? item.isUserLocked : false
  );
  const [title, setTitle] = useState(item.title);
  const [summary, setSummary] = useState(item.summary);
  const [tagsText, setTagsText] = useState(item.tags.join(', '));
  const [userNote, setUserNote] = useState(isAdminItem ? item.userNote : '');
  const [saveFeedback, setSaveFeedback] = useState<string | null>(null);

  // 依據權限動態決定可見資料夾分頁（Public 僅單一摘要筆記頁籤；Admin 開放四枚完整頁籤）
  const availableTabs: DrawerTabDef[] = useMemo(() => {
    if (!isAdminItem) {
      return [{ id: 'summary', label: '摘要筆記' }];
    }
    return [
      { id: 'summary', label: '摘要筆記' },
      { id: 'fulltext', label: '完整串文 / 離線全文' },
      { id: 'ocr', label: '圖面 OCR / 逐字稿' },
      { id: 'metadata', label: '系統 Metadata' },
    ];
  }, [isAdminItem]);

  // 原生 <dialog> Top-Layer 啟用與背景捲動鎖定（提供原生 inert、ESC 關閉與焦點還原）
  useEffect(() => {
    const dialog = dialogRef.current;
    if (dialog && !dialog.open) {
      dialog.showModal();
    }
    const prevOverflow = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.body.style.overflow = prevOverflow;
    };
  }, []);

  // 管理員懶載入冷資料表
  useEffect(() => {
    if (!isAdminItem) return;
    const controller = new AbortController();

    fetch(`/api/items/${item.id}/content`, {
      signal: controller.signal,
    })
      .then((res) => res.json())
      .then(
        (data: {
          ok?: boolean;
          previewUrl?: string | null;
          content?: LazyColdContent | null;
        }) => {
          if (data.ok) {
            if (data.previewUrl) setPreviewUrl(data.previewUrl);
            setColdContent(data.content ?? null);
          }
        }
      )
      .catch(() => undefined)
      .finally(() => {
        if (!controller.signal.aborted) {
          setLoadingCold(false);
        }
      });

    return () => controller.abort();
  }, [isAdminItem, item.id]);

  // WAI-ARIA Tablist 左右方向鍵導覽（Selection follows focus）
  function handleTabKeyDown(
    e: React.KeyboardEvent<HTMLButtonElement>,
    idx: number
  ) {
    if (availableTabs.length <= 1) return;
    let nextIdx = -1;
    if (e.key === 'ArrowRight') {
      nextIdx = (idx + 1) % availableTabs.length;
    } else if (e.key === 'ArrowLeft') {
      nextIdx = (idx - 1 + availableTabs.length) % availableTabs.length;
    } else if (e.key === 'Home') {
      nextIdx = 0;
    } else if (e.key === 'End') {
      nextIdx = availableTabs.length - 1;
    }
    if (nextIdx >= 0) {
      e.preventDefault();
      const targetTab = availableTabs[nextIdx]!;
      setActiveTab(targetTab.id);
      const btn = tabRefs.current[targetTab.id];
      btn?.focus();
      btn?.scrollIntoView({ block: 'nearest', inline: 'nearest' });
    }
  }

  function selectTab(id: DrawerTabId) {
    setActiveTab(id);
    tabRefs.current[id]?.scrollIntoView({
      block: 'nearest',
      inline: 'nearest',
    });
  }

  function handleSave(e: React.FormEvent) {
    e.preventDefault();
    if (!isAdminItem) return;

    const parsedTags = tagsText
      .split(/[,，]+/)
      .map((t) => t.trim())
      .filter(Boolean);

    startTransition(async () => {
      const res = await updateItemAction({
        itemId: item.id,
        categorySlug,
        visibility,
        status,
        isStarred,
        isUserLocked,
        title,
        summary,
        tags: parsedTags,
        userNote,
      });
      setSaveFeedback(
        res.ok
          ? '✓ 已儲存書目變更並同步雙軌檢索索引'
          : (res.error ?? '儲存失敗')
      );
    });
  }

  const authorDisplay = item.authorUsername
    ? `@${item.authorUsername.replace(/^@/, '')}`
    : item.authorName || item.domain || item.platform;
  const fullDateDisplay = formatShortDate(
    item.collectedAt ?? item.postCreatedAt
  );
  const domainLabel = item.domain || item.platform;
  const isPublicStamp = !isAdminItem || visibility === 'public';

  const metadataJson = useMemo(() => {
    if (!isAdminItem) return '';
    const payload = {
      id: item.id,
      platform: item.platform,
      externalId: item.externalId,
      ingestSource: item.ingestSource,
      contentArchetype: item.contentArchetype,
      domain: item.domain,
      url: item.url,
      categorySlug,
      visibility,
      status,
      aiStatus: item.aiStatus,
      isUserLocked,
      isStarred,
      postType: item.postType,
      mediaType: item.mediaType,
      mediaCount: item.mediaCount,
      threadParts: item.threadParts,
      thumbnailStatus: item.thumbnailStatus,
      thumbnailDimensions:
        item.thumbnailWidth && item.thumbnailHeight
          ? `${item.thumbnailWidth}x${item.thumbnailHeight}`
          : null,
      isRepresentativeOnly: item.isRepresentativeOnly,
      platformBadges: item.platformBadges,
      collectedAt: item.collectedAt,
      postCreatedAt: item.postCreatedAt,
      coldMetadata: coldContent
        ? {
            contentFormat: coldContent.contentFormat,
            locationName: coldContent.locationName || null,
            hashtags: coldContent.hashtags,
            mentions: coldContent.mentions,
            savedCollections: coldContent.savedCollections,
            extractedEntities: coldContent.extractedEntities,
            extraPayload: coldContent.extraPayload ?? {},
          }
        : 'loading_or_empty',
    };
    return JSON.stringify(payload, null, 2);
  }, [
    isAdminItem,
    item,
    categorySlug,
    visibility,
    status,
    isUserLocked,
    isStarred,
    coldContent,
  ]);

  return (
    <dialog
      ref={dialogRef}
      aria-labelledby={headingId}
      onClose={onClose}
      onClick={(e) => {
        if (sheetRef.current && !sheetRef.current.contains(e.target as Node)) {
          onClose();
        }
      }}
      className="slide-drawer-dialog"
    >
      <div ref={sheetRef} className="slide-drawer-sheet">
        {/* 4.6 單行書目標頭 (.ledger-header) — 嚴禁多層方框堆疊 */}
        <header className="ledger-header flex shrink-0 items-center justify-between gap-2 bg-[#F2E8D7] px-4 py-3.5 sm:px-5">
          {/* 左側單行資訊流：[分類色點 9px] + 主題中文名（粗宋體） + / + 來源網域（等寬小字省略號） */}
          <div className="flex min-w-0 flex-1 items-center gap-2">
            <span
              aria-hidden="true"
              className="h-[9px] w-[9px] shrink-0 rounded-full"
              style={{ backgroundColor: swatch.dot }}
            />
            <span className="font-serif-editorial shrink-0 text-sm font-bold text-[#2C221E]">
              {item.categoryName}
            </span>
            <span aria-hidden="true" className="text-xs text-[#8F7E72]">
              /
            </span>
            <span className="font-mono-code truncate text-xs text-[#8F7E72]">
              {domainLabel}
            </span>
          </div>

          {/* 右側操作區：狀態印章 + 28px × 28px 圓形 ✕ 闔上按鈕 */}
          <div className="flex shrink-0 items-center gap-2">
            {isPublicStamp ? (
              <span className="font-serif-editorial inline-flex items-center gap-1 rounded border border-[#2E8B57]/45 bg-[#2E8B57]/10 px-2 py-0.5 text-[11px] font-bold text-[#2E8B57]">
                公開書架
              </span>
            ) : (
              <span
                className="font-serif-editorial inline-flex items-center gap-1 rounded border border-[#966624]/55 px-2 py-0.5 text-[11px] font-bold text-[#2C221E]"
                style={{ background: 'var(--brass-gradient)' }}
              >
                私密書房
              </span>
            )}

            <button
              type="button"
              autoFocus
              onClick={onClose}
              aria-label="闔上活頁閱讀抽屜"
              className="flex h-7 w-7 cursor-pointer items-center justify-center rounded-full border border-[#8F7E72]/40 bg-[#FAF6EE] text-[#2C221E] transition hover:border-[#B84A39] hover:bg-[#B84A39] hover:text-white"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        </header>

        {/* 4.6 活頁資料夾分頁列 (.folder-tabs) */}
        <div
          role="tablist"
          aria-label="活頁書目分頁"
          className="folder-tabs-bar shrink-0"
        >
          {availableTabs.map((tab, idx) => {
            const selected = activeTab === tab.id;
            return (
              <button
                key={tab.id}
                ref={(el) => {
                  tabRefs.current[tab.id] = el;
                }}
                id={`drawer-tab-${tab.id}`}
                type="button"
                role="tab"
                aria-selected={selected}
                tabIndex={selected ? 0 : -1}
                onClick={() => selectTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(e, idx)}
                className="folder-tab-btn cursor-pointer"
              >
                {tab.label}
              </button>
            );
          })}
        </div>

        {/* 活頁主內容捲動閱讀區 */}
        <div className="flex-1 overflow-y-auto px-5 py-5 sm:px-6">
          {/* ================================================================
             Tab 1: [ 摘要筆記 ] (Public 與 Admin 共用，Admin 額外顯示原圖預覽與整理表單)
             ================================================================ */}
          <div
            role="tabpanel"
            aria-labelledby="drawer-tab-summary"
            hidden={activeTab !== 'summary'}
            className="space-y-5"
          >
            {/* 主標題與副標資訊 */}
            <div>
              <h2
                id={headingId}
                className="font-serif-editorial text-lg leading-snug font-bold text-[#2C221E] sm:text-xl"
              >
                {item.title ||
                  item.summary.split(/[。！？\n]/)[0] ||
                  `${item.categoryName} · 知識藏書`}
              </h2>

              <div className="font-mono-code mt-1.5 flex flex-wrap items-center gap-2 text-[11px] text-[#8F7E72]">
                <span className="uppercase">{item.platform}</span>
                {item.threadParts > 1 && (
                  <span>· 串文共 {item.threadParts} 則</span>
                )}
                {item.platformBadges.readingTimeMin && (
                  <span>· 約 {item.platformBadges.readingTimeMin} 分鐘閱讀</span>
                )}
              </div>
            </div>

            {/* Admin 模式：拍立得私有高解析原圖預覽；Public 模式：凸版藏書票隔離提示 */}
            {isAdminItem && previewUrl ? (
              <div className="polaroid-card overflow-hidden">
                <div className="overflow-hidden rounded-[2px] bg-[#EFE7D8]">
                  <img
                    src={previewUrl}
                    alt={item.title || item.summary.slice(0, 40)}
                    className="max-h-[420px] w-full object-contain"
                  />
                </div>
                {item.isRepresentativeOnly && item.mediaCount > 1 && (
                  <div className="mt-2.5 flex items-center gap-1.5 text-xs text-[#68584D]">
                    <Info className="h-3.5 w-3.5 shrink-0 text-[#B84A39]" />
                    <span>
                      多圖／輪播貼文僅收錄單張代表縮圖（共 {item.mediaCount}{' '}
                      張媒體），點擊下方「查閱原始出處」可瀏覽完整圖輯。
                    </span>
                  </div>
                )}
              </div>
            ) : !isAdminItem && item.contentArchetype === 'visual' ? (
              <div className="curated-plate rounded-xl p-4 text-[#2C221E]">
                <div className="flex items-center gap-1.5 text-xs font-semibold text-[#B84A39]">
                  <ShieldCheck className="h-4 w-4 shrink-0" />
                  <span>公開書架版權保護（Curated Plate）</span>
                </div>
                <p className="mt-1.5 text-xs leading-[1.7] text-[#68584D]">
                  公開書架僅呈現策展標題、主題分類與 AI 繁體中文摘要；原始版權圖影、完整串文與私密筆記均於伺服器端硬隔離，不對外簽發或傳輸。
                </p>
              </div>
            ) : null}

            {/* AI 繁體中文重點摘要框 */}
            <div className="rounded-xl border border-[#8F7E72]/28 bg-[#F2E8D7]/70 p-4">
              <div className="font-mono-code text-[11px] font-semibold tracking-wider text-[#8F7E72]">
                CURATED SUMMARY · AI 繁中重點摘要
              </div>
              <p className="mt-2 whitespace-pre-wrap text-sm leading-[1.78] text-[#2C221E]">
                {item.summary || '（尚無 AI 摘要）'}
              </p>
            </div>

            {/* 索引標籤 */}
            {item.tags.length > 0 && (
              <div className="flex flex-wrap gap-1.5">
                {item.tags.map((t) => (
                  <span
                    key={t}
                    className="font-mono-code rounded-full border border-[#8F7E72]/30 bg-[#F2E8D7]/55 px-2.5 py-0.5 text-xs text-[#68584D]"
                  >
                    #{t}
                  </span>
                ))}
              </div>
            )}

            {/* Admin 專屬：書房整理、防覆蓋鎖定與私密筆記表單 */}
            {isAdminItem && (
              <form
                onSubmit={handleSave}
                className="space-y-3.5 rounded-xl border border-[#B5843C]/45 bg-[#F2E8D7]/55 p-4"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[#8F7E72]/25 pb-2.5">
                  <span className="font-serif-editorial text-xs font-bold text-[#2C221E]">
                    書房策展編輯與鎖定控制
                  </span>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setIsStarred((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                        isStarred
                          ? 'border-[#C88A24] bg-[#F5DBA2]/60 text-[#2C221E]'
                          : 'border-[#8F7E72]/35 bg-[#FAF6EE] text-[#68584D]'
                      }`}
                    >
                      <Star
                        className={`h-3 w-3 ${
                          isStarred ? 'fill-[#C88A24] text-[#966624]' : ''
                        }`}
                      />
                      星號
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsUserLocked((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-full border px-2.5 py-1 text-xs font-medium transition ${
                        isUserLocked
                          ? 'border-[#B84A39] bg-[#B84A39]/12 text-[#B84A39]'
                          : 'border-[#8F7E72]/35 bg-[#FAF6EE] text-[#68584D]'
                      }`}
                    >
                      {isUserLocked ? (
                        <Lock className="h-3 w-3" />
                      ) : (
                        <Unlock className="h-3 w-3" />
                      )}
                      {isUserLocked ? '已鎖定防覆蓋' : '未鎖定'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] font-medium text-[#68584D]">
                      主題分類
                    </label>
                    <select
                      value={categorySlug}
                      onChange={(e) => setCategorySlug(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-[#8F7E72]/40 bg-[#FAF6EE] px-2.5 py-1.5 text-xs text-[#2C221E] outline-none focus:border-[#B84A39]"
                    >
                      {categories.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#68584D]">
                      書架可見度
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setVisibility((v) =>
                          v === 'public' ? 'private' : 'public'
                        )
                      }
                      className={`mt-1 flex w-full items-center justify-center gap-1 rounded-lg border py-1.5 text-xs font-medium transition ${
                        visibility === 'public'
                          ? 'border-[#2E8B57] bg-[#2E8B57]/12 text-[#2E8B57]'
                          : 'border-[#C88A24] bg-[#F5DBA2]/55 text-[#84581B]'
                      }`}
                    >
                      {visibility === 'public' ? (
                        <>
                          <Globe className="h-3.5 w-3.5" />
                          公開書架
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          私密書房
                        </>
                      )}
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-[#68584D]">
                      整理狀態
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as ItemStatus)}
                      className="mt-1 w-full rounded-lg border border-[#8F7E72]/40 bg-[#FAF6EE] px-2.5 py-1.5 text-xs text-[#2C221E] outline-none focus:border-[#B84A39]"
                    >
                      <option value="inbox">收件匣 (Inbox)</option>
                      <option value="actionable">待辦行動 (Actionable)</option>
                      <option value="reference">知識參考 (Reference)</option>
                      <option value="archived">已封存 (Archived)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#68584D]">
                    策展標題
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#8F7E72]/40 bg-[#FAF6EE] px-3 py-1.5 text-sm text-[#2C221E] outline-none focus:border-[#B84A39]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#68584D]">
                    AI 繁中重點摘要
                  </label>
                  <textarea
                    rows={3}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    className="mt-1 w-full rounded-lg border border-[#8F7E72]/40 bg-[#FAF6EE] px-3 py-2 text-sm leading-relaxed text-[#2C221E] outline-none focus:border-[#B84A39]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#68584D]">
                    索引標籤（逗號分隔）
                  </label>
                  <input
                    type="text"
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    className="font-mono-code mt-1 w-full rounded-lg border border-[#8F7E72]/40 bg-[#FAF6EE] px-3 py-1.5 text-xs text-[#2C221E] outline-none focus:border-[#B84A39]"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-[#68584D]">
                    書房私密手札（僅本人可見，納入私密檢索）
                  </label>
                  <textarea
                    rows={2}
                    value={userNote}
                    onChange={(e) => setUserNote(e.target.value)}
                    placeholder="寫下閱讀批註、靈感或後續行動..."
                    className="mt-1 w-full rounded-lg border border-[#8F7E72]/40 bg-[#FAF6EE] px-3 py-2 text-sm text-[#2C221E] outline-none focus:border-[#B84A39]"
                  />
                </div>

                <div className="flex items-center justify-between gap-2 pt-1">
                  <span className="text-xs font-medium text-[#2E8B57]">
                    {saveFeedback}
                  </span>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="inline-flex cursor-pointer items-center gap-1.5 rounded-full bg-[#2C221E] px-4 py-1.5 text-xs font-semibold text-[#FAF6EE] transition hover:bg-[#B84A39] disabled:opacity-50"
                  >
                    {isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    儲存書目變更
                  </button>
                </div>
              </form>
            )}
          </div>

          {/* ================================================================
             Tab 2: [ 完整串文 / 離線全文 ] (Admin 專屬)
             ================================================================ */}
          {isAdminItem && (
            <div
              role="tabpanel"
              aria-labelledby="drawer-tab-fulltext"
              hidden={activeTab !== 'fulltext'}
              className="space-y-4"
            >
              {loadingCold ? (
                <div className="flex items-center gap-2 rounded-xl border border-[#8F7E72]/30 bg-[#F2E8D7]/60 p-4 text-xs text-[#68584D]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#B84A39]" />
                  正在從冷資料表調閱完整串文與離線正文...
                </div>
              ) : !coldContent ||
                (!coldContent.rawText &&
                  !coldContent.caption &&
                  !coldContent.mediaSummary) ? (
                <div className="rounded-xl border border-dashed border-[#8F7E72]/40 bg-[#F2E8D7]/35 p-6 text-center text-xs text-[#68584D]">
                  此條目目前尚無合併串文或離線全文紀錄。
                </div>
              ) : (
                <>
                  {(coldContent.rawText || coldContent.caption) && (
                    <div className="rounded-xl border border-[#8F7E72]/32 bg-white/80 p-4 shadow-2xs">
                      <div className="mb-2.5 flex items-center justify-between border-b border-[#8F7E72]/20 pb-2">
                        <span className="font-serif-editorial text-xs font-bold text-[#2C221E]">
                          {coldContent.contentFormat === 'markdown'
                            ? '網頁離線 Markdown 正文快照'
                            : '合併完整串文 / 原始貼文全文'}
                        </span>
                        <span className="font-mono-code rounded bg-[#F2E8D7] px-2 py-0.5 text-[10px] text-[#68584D] uppercase">
                          {coldContent.contentFormat}
                        </span>
                      </div>
                      <pre className="whitespace-pre-wrap font-sans text-sm leading-[1.8] text-[#2C221E]">
                        {coldContent.rawText || coldContent.caption}
                      </pre>
                    </div>
                  )}

                  {coldContent.mediaSummary && (
                    <div className="rounded-xl border border-[#8F7E72]/32 bg-[#F2E8D7]/55 p-4">
                      <div className="font-serif-editorial mb-1.5 text-xs font-bold text-[#2C221E]">
                        媒體敘事摘要（Media Narrative）
                      </div>
                      <p className="whitespace-pre-wrap text-sm leading-[1.75] text-[#68584D]">
                        {coldContent.mediaSummary}
                      </p>
                    </div>
                  )}

                  {coldContent.extractedUrls.length > 0 && (
                    <div className="rounded-xl border border-[#8F7E72]/32 bg-white/75 p-4">
                      <div className="font-serif-editorial mb-2 text-xs font-bold text-[#2C221E]">
                        內文提及之外部連結
                      </div>
                      <ul className="space-y-1.5 text-xs">
                        {coldContent.extractedUrls.map((raw) => {
                          const safe = sanitizeExternalUrl(raw);
                          if (!safe) return null;
                          return (
                            <li key={safe}>
                              <a
                                href={safe}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="font-mono-code inline-flex items-center gap-1 break-all text-[#B84A39] hover:underline"
                              >
                                {safe}
                                <ExternalLink className="h-3 w-3 shrink-0" />
                              </a>
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ================================================================
             Tab 3: [ 圖面 OCR / 逐字稿 ] (Admin 專屬)
             ================================================================ */}
          {isAdminItem && (
            <div
              role="tabpanel"
              aria-labelledby="drawer-tab-ocr"
              hidden={activeTab !== 'ocr'}
              className="space-y-4"
            >
              {loadingCold ? (
                <div className="flex items-center gap-2 rounded-xl border border-[#8F7E72]/30 bg-[#F2E8D7]/60 p-4 text-xs text-[#68584D]">
                  <Loader2 className="h-4 w-4 animate-spin text-[#B84A39]" />
                  正在從冷資料表調閱圖面 OCR 與影音逐字稿...
                </div>
              ) : !coldContent ||
                (coldContent.onScreenText.length === 0 &&
                  !coldContent.transcript) ? (
                <div className="rounded-xl border border-dashed border-[#8F7E72]/40 bg-[#F2E8D7]/35 p-6 text-center text-xs text-[#68584D]">
                  此條目無圖面擷取文字（OCR）或影音逐字稿。
                </div>
              ) : (
                <>
                  {coldContent.onScreenText.length > 0 && (
                    <div className="rounded-xl border border-[#8F7E72]/32 bg-white/80 p-4 shadow-2xs">
                      <div className="font-serif-editorial mb-2.5 border-b border-[#8F7E72]/20 pb-2 text-xs font-bold text-[#2C221E]">
                        畫面文字擷取（On-Screen OCR）
                      </div>
                      <ul className="list-inside list-disc space-y-1.5 text-sm leading-relaxed text-[#2C221E]">
                        {coldContent.onScreenText.map((line, i) => (
                          <li key={`${i}-${line.slice(0, 24)}`}>{line}</li>
                        ))}
                      </ul>
                    </div>
                  )}

                  {coldContent.transcript && (
                    <div className="rounded-xl border border-[#8F7E72]/32 bg-white/80 p-4 shadow-2xs">
                      <div className="mb-2.5 flex items-center justify-between border-b border-[#8F7E72]/20 pb-2">
                        <span className="font-serif-editorial text-xs font-bold text-[#2C221E]">
                          影音逐字稿（Transcript）
                        </span>
                        {coldContent.transcriptTruncated && (
                          <span className="font-mono-code text-[10.5px] text-[#B84A39]">
                            TRUNCATED
                          </span>
                        )}
                      </div>
                      <pre className="whitespace-pre-wrap font-sans text-sm leading-[1.8] text-[#2C221E]">
                        {coldContent.transcript}
                      </pre>
                    </div>
                  )}
                </>
              )}
            </div>
          )}

          {/* ================================================================
             Tab 4: [ 系統 Metadata ] (Admin 專屬，等寬字體格式化 JSON)
             ================================================================ */}
          {isAdminItem && (
            <div
              role="tabpanel"
              aria-labelledby="drawer-tab-metadata"
              hidden={activeTab !== 'metadata'}
            >
              <div className="rounded-xl border border-[#8F7E72]/35 bg-[#2C221E] p-4 text-[#FAF6EE] shadow-inner">
                <div className="font-mono-code mb-2 flex items-center justify-between border-b border-[#8F7E72]/30 pb-2 text-[11px] text-[#F5DBA2]">
                  <span>SYSTEM · METADATA INSPECTOR</span>
                  <span>ID #{item.id}</span>
                </div>
                <pre className="font-mono-code overflow-x-auto text-xs leading-relaxed text-[#FAF6EE]/92">
                  {metadataJson}
                </pre>
              </div>
            </div>
          )}
        </div>

        {/* 4.6 抽屜底部操作列 (.drawer-footer) */}
        <footer className="drawer-footer flex shrink-0 items-center justify-between gap-3 border-t border-[#8F7E72]/28 bg-[#F2E8D7]/85 px-5 py-3.5">
          <div className="min-w-0">
            <div className="font-mono-code truncate text-xs font-medium text-[#2C221E]">
              {authorDisplay}
            </div>
            <div className="font-mono-code text-[11px] text-[#8F7E72]">
              {fullDateDisplay}
            </div>
          </div>

          {safeUrl ? (
            <a
              href={safeUrl}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex shrink-0 items-center gap-1 rounded-full bg-[#2C221E] px-4 py-2 text-xs font-semibold text-[#FAF6EE] shadow-xs transition-colors hover:bg-[#B84A39]"
            >
              查閱原始出處 ↗
            </a>
          ) : (
            <span className="font-mono-code text-xs text-[#8F7E72]">
              無外部連結
            </span>
          )}
        </footer>
      </div>
    </dialog>
  );
}
