/**
 * 六色莫蘭迪和紙便利貼色票系統（design.md §2.2）
 * 保留資料庫既有 category_slug（對齊上游 Meta Muse 8 大預設分類與動態 custom-* 分類），
 * 於前端視覺層映射至溫潤和紙色票與對應色點。
 */

export interface WashiSwatch {
  key: 'linen' | 'blue' | 'violet' | 'sage' | 'terracotta' | 'rose';
  label: string;
  bg: string;
  dot: string;
  border: string;
  tapeBg: string;
}

export const WASHI_SWATCHES: Record<WashiSwatch['key'], WashiSwatch> = {
  linen: {
    key: 'linen',
    label: '溫潤亞麻米',
    bg: '#EFE7D8',
    dot: '#8F7E72',
    border: 'rgba(143, 126, 114, 0.30)',
    tapeBg: 'rgba(255, 250, 240, 0.62)',
  },
  blue: {
    key: 'blue',
    label: '霧霾和紙藍',
    bg: '#DCE8F2',
    dot: '#5B8AB5',
    border: 'rgba(91, 138, 181, 0.28)',
    tapeBg: 'rgba(248, 252, 255, 0.58)',
  },
  violet: {
    key: 'violet',
    label: '淡藤和紙紫',
    bg: '#E8DEF0',
    dot: '#8C6FA8',
    border: 'rgba(140, 111, 168, 0.28)',
    tapeBg: 'rgba(252, 248, 255, 0.58)',
  },
  sage: {
    key: 'sage',
    label: '鼠尾草和紙綠',
    bg: '#DCEBE0',
    dot: '#5D8A68',
    border: 'rgba(93, 138, 104, 0.28)',
    tapeBg: 'rgba(247, 253, 249, 0.58)',
  },
  terracotta: {
    key: 'terracotta',
    label: '赤陶和紙橘',
    bg: '#F6E1D3',
    dot: '#C47449',
    border: 'rgba(196, 116, 73, 0.28)',
    tapeBg: 'rgba(255, 249, 244, 0.60)',
  },
  rose: {
    key: 'rose',
    label: '枯玫瑰和紙粉',
    bg: '#F5DCE4',
    dot: '#B8637D',
    border: 'rgba(184, 99, 125, 0.28)',
    tapeBg: 'rgba(255, 248, 250, 0.58)',
  },
};

const SLUG_TO_WASHI_KEY: Record<string, WashiSwatch['key']> = {
  all: 'linen',
  // design.md §2.2 標準語意色票
  'ai-engineering': 'blue',
  'product-design': 'violet',
  'essays-thinking': 'sage',
  'visual-inspiration': 'terracotta',
  'video-podcasts': 'rose',
  // 現有資料庫 8 大固定 category_slug 對映
  'ai-agent-devtools': 'blue',
  'language-learning': 'sage',
  'karina-aespa': 'rose',
  'fitness-sports': 'sage',
  'hairstyle-fashion': 'violet',
  'taipei-food-travel': 'terracotta',
  'finance-learning': 'blue',
  'life-entertainment': 'linen',
};

const CYCLE_KEYS: WashiSwatch['key'][] = [
  'blue',
  'violet',
  'sage',
  'terracotta',
  'rose',
  'linen',
];

export function getWashiSwatch(slug: string, indexFallback?: number): WashiSwatch {
  const mappedKey = SLUG_TO_WASHI_KEY[slug];
  if (mappedKey) {
    return WASHI_SWATCHES[mappedKey];
  }
  if (typeof indexFallback === 'number' && indexFallback >= 0) {
    return WASHI_SWATCHES[CYCLE_KEYS[indexFallback % CYCLE_KEYS.length]!];
  }
  let hash = 0;
  for (let i = 0; i < slug.length; i += 1) {
    hash = (hash * 31 + slug.charCodeAt(i)) >>> 0;
  }
  return WASHI_SWATCHES[CYCLE_KEYS[hash % CYCLE_KEYS.length]!];
}

export function formatShortDate(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso.slice(0, 10);
  const yyyy = d.getFullYear();
  const mm = String(d.getMonth() + 1).padStart(2, '0');
  const dd = String(d.getDate()).padStart(2, '0');
  return `${yyyy}-${mm}-${dd}`;
}

export function formatDurationBadge(sec?: number): string | null {
  if (!sec || sec <= 0) return null;
  const mins = Math.floor(sec / 60);
  const rem = sec % 60;
  return `${mins}:${String(rem).padStart(2, '0')}`;
}
