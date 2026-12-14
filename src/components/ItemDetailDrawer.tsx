'use client';

import { useEffect, useState, useTransition } from 'react';
import {
  ExternalLink,
  Globe,
  Info,
  Loader2,
  Lock,
  Save,
  ShieldAlert,
  Star,
  Unlock,
  X,
} from 'lucide-react';
import { updateItemAction } from '@/actions/collection-actions';
import type { ItemStatus, VisibilityMode } from '@/db/schema';
import type { CategorySummaryDto, CollectionItemDto } from '@/lib/search';
import { sanitizeExternalUrl } from '@/lib/url-normalizer';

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
  const isAdminItem = item.mode === 'admin';
  const safeUrl = sanitizeExternalUrl(item.url);

  // 冷資料表與 1600px 預覽大圖（僅管理員透過 API Lazy Load）
  const [loadingCold, setLoadingCold] = useState(isAdminItem);
  const [previewUrl, setPreviewUrl] = useState<string | null>(
    isAdminItem ? item.thumbnailUrl : null
  );
  const [coldContent, setColdContent] = useState<LazyColdContent | null>(null);

  // 管理員編輯表單狀態（由外層 key={item.id} 保證切換項目時乾淨初始化）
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
      setSaveFeedback(res.ok ? '✅ 已儲存變更並更新雙軌搜尋索引' : (res.error ?? '儲存失敗'));
    });
  }

  return (
    <div className="fixed inset-0 z-50 flex justify-end bg-black/45 backdrop-blur-xs">
      <div className="flex h-full w-full max-w-2xl flex-col overflow-y-auto bg-white shadow-2xl dark:bg-stone-950">
        {/* 頂部標題列 */}
        <div className="sticky top-0 z-10 flex items-center justify-between border-b border-stone-200 bg-white/95 px-6 py-4 backdrop-blur-md dark:border-stone-800 dark:bg-stone-950/95">
          <div className="flex items-center gap-2 text-xs font-medium">
            <span
              className="rounded-full px-2.5 py-0.5 text-white"
              style={{ backgroundColor: item.categoryColor }}
            >
              {item.categoryName}
            </span>
            <span className="rounded bg-stone-100 px-2 py-0.5 uppercase dark:bg-stone-800">
              {item.platform}
            </span>
            {item.threadParts > 1 && (
              <span className="text-stone-500">
                串文共 {item.threadParts} 則
              </span>
            )}
          </div>

          <div className="flex items-center gap-2">
            {safeUrl && (
              <a
                href={safeUrl}
                target="_blank"
                rel="noopener noreferrer"
                className="inline-flex items-center gap-1 rounded-xl bg-stone-900 px-3 py-1.5 text-xs font-medium text-white hover:bg-stone-700 dark:bg-stone-100 dark:text-stone-900"
              >
                開啟原貼文
                <ExternalLink className="h-3.5 w-3.5" />
              </a>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="關閉詳情抽屜"
              className="rounded-xl p-1.5 text-stone-500 hover:bg-stone-100 dark:hover:bg-stone-800"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
        </div>

        <div className="space-y-6 p-6">
          {/* 預覽視覺區：管理員顯示 1600px GCS 大圖，公開訪客顯示版權隔離說明色卡 */}
          {isAdminItem && previewUrl ? (
            <div className="overflow-hidden rounded-2xl border border-stone-200 bg-stone-100 dark:border-stone-800 dark:bg-stone-900">
              <img
                src={previewUrl}
                alt={item.title || item.summary.slice(0, 40)}
                className="max-h-[480px] w-full object-contain"
              />
              {item.isRepresentativeOnly && (
                <div className="flex items-center gap-1.5 border-t border-stone-200 bg-stone-50 px-4 py-2 text-xs text-stone-600 dark:border-stone-800 dark:bg-stone-900 dark:text-stone-400">
                  <Info className="h-3.5 w-3.5 shrink-0 text-violet-500" />
                  多圖／輪播貼文僅收錄單張代表縮圖（共 {item.mediaCount}{' '}
                  張媒體），完整內容請點擊右上角開啟原貼文。
                </div>
              )}
            </div>
          ) : !isAdminItem ? (
            <div
              className="rounded-2xl p-6 text-white"
              style={{
                background: `linear-gradient(135deg, ${item.categoryColor} 0%, #1c1917 100%)`,
              }}
            >
              <div className="flex items-center gap-2 text-xs font-medium opacity-85">
                <ShieldAlert className="h-4 w-4" />
                <span>伺服器端版權與隱私分流保護中（Public Showcase Mode）</span>
              </div>
              <p className="mt-2 text-xs leading-relaxed text-white/85">
                未登入公開展示模式僅讀取熱資料表之結構化標題、分類色卡與 AI
                繁體中文摘要；原始圖影、合併完整串文、Reels
                逐字稿與個人筆記均於伺服器端硬隔離，不對外查詢或傳輸。
              </p>
            </div>
          ) : null}

          {/* 標題、作者與摘要資訊（公開訪客唯讀檢視） */}
          {!isAdminItem && (
            <div className="space-y-4">
              {item.title && (
                <h2 className="text-xl font-bold text-stone-900 dark:text-stone-100">
                  {item.title}
                </h2>
              )}
              <div className="text-xs text-stone-500 dark:text-stone-400">
                作者：
                {item.authorUsername
                  ? `@${item.authorUsername}`
                  : item.authorName || item.domain || '未知作者'}
              </div>
              <div className="rounded-2xl border border-stone-200 bg-stone-50 p-4 dark:border-stone-800 dark:bg-stone-900">
                <div className="text-xs font-semibold text-stone-500 dark:text-stone-400">
                  AI 繁體中文重點摘要
                </div>
                <p className="mt-2 whitespace-pre-wrap text-sm leading-relaxed text-stone-800 dark:text-stone-200">
                  {item.summary || '（尚無摘要）'}
                </p>
              </div>
              {item.tags.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {item.tags.map((t) => (
                    <span
                      key={t}
                      className="rounded-md bg-stone-100 px-2.5 py-1 text-xs text-stone-700 dark:bg-stone-800 dark:text-stone-300"
                    >
                      #{t}
                    </span>
                  ))}
                </div>
              )}
            </div>
          )}

          {/* 管理員專屬：整理編輯表單 + 冷資料表完整原文／逐字稿／OCR */}
          {isAdminItem && (
            <>
              <form
                onSubmit={handleSave}
                className="space-y-4 rounded-2xl border border-stone-200 bg-stone-50/70 p-4 dark:border-stone-800 dark:bg-stone-900/60"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-stone-700 dark:text-stone-300">
                    管理員整理與可見度控制
                  </span>

                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={() => setIsStarred((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                        isStarred
                          ? 'border-amber-400 bg-amber-50 text-amber-800 dark:bg-amber-950/50 dark:text-amber-200'
                          : 'border-stone-200 bg-white text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300'
                      }`}
                    >
                      <Star
                        className={`h-3.5 w-3.5 ${isStarred ? 'fill-amber-400 text-amber-500' : ''}`}
                      />
                      星號
                    </button>

                    <button
                      type="button"
                      onClick={() => setIsUserLocked((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-xs font-medium ${
                        isUserLocked
                          ? 'border-violet-400 bg-violet-50 text-violet-800 dark:bg-violet-950/50 dark:text-violet-200'
                          : 'border-stone-200 bg-white text-stone-600 dark:border-stone-700 dark:bg-stone-800 dark:text-stone-300'
                      }`}
                    >
                      {isUserLocked ? (
                        <Lock className="h-3.5 w-3.5" />
                      ) : (
                        <Unlock className="h-3.5 w-3.5" />
                      )}
                      {isUserLocked ? '已鎖定防上游覆蓋' : '未鎖定'}
                    </button>
                  </div>
                </div>

                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div>
                    <label className="block text-[11px] font-medium text-stone-500">
                      主分類
                    </label>
                    <select
                      value={categorySlug}
                      onChange={(e) => setCategorySlug(e.target.value)}
                      className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs outline-none dark:border-stone-700 dark:bg-stone-950"
                    >
                      {categories.map((c) => (
                        <option key={c.slug} value={c.slug}>
                          {c.name}
                        </option>
                      ))}
                    </select>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-stone-500">
                      公開／私密可見度
                    </label>
                    <button
                      type="button"
                      onClick={() =>
                        setVisibility((v) =>
                          v === 'public' ? 'private' : 'public'
                        )
                      }
                      className={`mt-1 flex w-full items-center justify-center gap-1.5 rounded-xl border py-1.5 text-xs font-medium ${
                        visibility === 'public'
                          ? 'border-emerald-500 bg-emerald-50 text-emerald-800 dark:bg-emerald-950/40 dark:text-emerald-300'
                          : 'border-amber-500 bg-amber-50 text-amber-800 dark:bg-amber-950/40 dark:text-amber-300'
                      }`}
                    >
                      {visibility === 'public' ? (
                        <>
                          <Globe className="h-3.5 w-3.5" />
                          公開展示 (Public)
                        </>
                      ) : (
                        <>
                          <Lock className="h-3.5 w-3.5" />
                          僅本人私密 (Private)
                        </>
                      )}
                    </button>
                  </div>

                  <div>
                    <label className="block text-[11px] font-medium text-stone-500">
                      行動整理狀態
                    </label>
                    <select
                      value={status}
                      onChange={(e) => setStatus(e.target.value as ItemStatus)}
                      className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-2.5 py-1.5 text-xs outline-none dark:border-stone-700 dark:bg-stone-950"
                    >
                      <option value="inbox">收件匣 (Inbox)</option>
                      <option value="actionable">待辦行動 (Actionable)</option>
                      <option value="reference">知識參考 (Reference)</option>
                      <option value="archived">已封存 (Archived)</option>
                    </select>
                  </div>
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-stone-500">
                    標題（文章／影片／書籤適用，社群貼文可留空）
                  </label>
                  <input
                    type="text"
                    value={title}
                    onChange={(e) => setTitle(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-sm outline-none dark:border-stone-700 dark:bg-stone-950"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-stone-500">
                    AI 繁中重點摘要
                  </label>
                  <textarea
                    rows={3}
                    value={summary}
                    onChange={(e) => setSummary(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm leading-relaxed outline-none dark:border-stone-700 dark:bg-stone-950"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-stone-500">
                    標籤（逗號分隔）
                  </label>
                  <input
                    type="text"
                    value={tagsText}
                    onChange={(e) => setTagsText(e.target.value)}
                    className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-1.5 text-xs outline-none dark:border-stone-700 dark:bg-stone-950"
                  />
                </div>

                <div>
                  <label className="block text-[11px] font-medium text-stone-500">
                    個人私密筆記（僅管理員可見，納入私人全文檢索）
                  </label>
                  <textarea
                    rows={3}
                    value={userNote}
                    onChange={(e) => setUserNote(e.target.value)}
                    placeholder="寫下你的心得、待實作靈感或補充連結..."
                    className="mt-1 w-full rounded-xl border border-stone-200 bg-white px-3 py-2 text-sm outline-none dark:border-stone-700 dark:bg-stone-950"
                  />
                </div>

                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs text-violet-600 dark:text-violet-400">
                    {saveFeedback}
                  </span>
                  <button
                    type="submit"
                    disabled={isPending}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-violet-600 px-4 py-2 text-xs font-semibold text-white hover:bg-violet-500 disabled:opacity-50"
                  >
                    {isPending ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Save className="h-3.5 w-3.5" />
                    )}
                    儲存變更
                  </button>
                </div>
              </form>

              {/* 冷資料表懶載入區塊 */}
              <div className="space-y-4">
                <h3 className="text-sm font-bold text-stone-800 dark:text-stone-200">
                  冷資料表私密原文與媒體理解（Lazy-Loaded Cold Table）
                </h3>

                {loadingCold ? (
                  <div className="flex items-center gap-2 rounded-xl border border-stone-200 p-4 text-xs text-stone-500 dark:border-stone-800">
                    <Loader2 className="h-4 w-4 animate-spin" />
                    正在從冷資料表載入完整串文、逐字稿與畫面文字...
                  </div>
                ) : !coldContent ? (
                  <p className="text-xs text-stone-500">尚無冷表長文資料。</p>
                ) : (
                  <div className="space-y-4">
                    {(coldContent.rawText || coldContent.caption) && (
                      <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
                        <div className="mb-2 text-xs font-semibold text-stone-500">
                          {coldContent.contentFormat === 'markdown'
                            ? '網頁離線 Markdown 正文快照'
                            : '合併完整原文 / Caption'}
                        </div>
                        <pre className="max-h-96 overflow-y-auto whitespace-pre-wrap font-sans text-sm leading-relaxed text-stone-800 dark:text-stone-200">
                          {coldContent.rawText || coldContent.caption}
                        </pre>
                      </div>
                    )}

                    {coldContent.mediaSummary && (
                      <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
                        <div className="mb-1.5 text-xs font-semibold text-stone-500">
                          IG 媒體敘事摘要 (Media Summary)
                        </div>
                        <p className="whitespace-pre-wrap text-sm leading-relaxed text-stone-700 dark:text-stone-300">
                          {coldContent.mediaSummary}
                        </p>
                      </div>
                    )}

                    {coldContent.transcript && (
                      <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
                        <div className="mb-1.5 text-xs font-semibold text-stone-500">
                          影音逐字稿 (Transcript)
                          {coldContent.transcriptTruncated ? ' · 已截斷' : ''}
                        </div>
                        <pre className="max-h-72 overflow-y-auto whitespace-pre-wrap font-sans text-xs leading-relaxed text-stone-700 dark:text-stone-300">
                          {coldContent.transcript}
                        </pre>
                      </div>
                    )}

                    {coldContent.onScreenText.length > 0 && (
                      <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
                        <div className="mb-2 text-xs font-semibold text-stone-500">
                          畫面文字擷取 (On-Screen OCR Text)
                        </div>
                        <ul className="list-inside list-disc space-y-1 text-xs text-stone-700 dark:text-stone-300">
                          {coldContent.onScreenText.map((line) => (
                            <li key={line}>{line}</li>
                          ))}
                        </ul>
                      </div>
                    )}

                    {coldContent.extractedUrls.length > 0 && (
                      <div className="rounded-xl border border-stone-200 bg-white p-4 dark:border-stone-800 dark:bg-stone-900">
                        <div className="mb-2 text-xs font-semibold text-stone-500">
                          內文提及之外部連結 (Extracted URLs)
                        </div>
                        <ul className="space-y-1 text-xs">
                          {coldContent.extractedUrls.map((raw) => {
                            const safe = sanitizeExternalUrl(raw);
                            if (!safe) return null;
                            return (
                              <li key={safe}>
                                <a
                                  href={safe}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  className="inline-flex items-center gap-1 break-all text-violet-600 hover:underline dark:text-violet-400"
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
                  </div>
                )}
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
