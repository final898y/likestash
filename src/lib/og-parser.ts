import { isSafePublicHttpUrl, sanitizeExternalUrl } from './url-normalizer';

export interface ParsedWebMetadata {
  title: string;
  description: string;
  authorName: string;
  siteName: string;
  imageUrl: string | null;
}

const FETCH_TIMEOUT_MS = 4500;
const MAX_HTML_BYTES = 512 * 1024; // 512 KB

function decodeHtmlEntities(input: string): string {
  return input
    .replace(/&amp;/gi, '&')
    .replace(/&quot;/gi, '"')
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, '<')
    .replace(/&gt;/gi, '>')
    .replace(/&#(\d+);/g, (_m, code) => String.fromCodePoint(Number(code)))
    .replace(/&#x([0-9a-f]+);/gi, (_m, hex) =>
      String.fromCodePoint(parseInt(hex, 16))
    )
    .trim();
}

function extractMetaContent(html: string, keys: string[]): string {
  for (const key of keys) {
    const escaped = key.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const regexA = new RegExp(
      `<meta[^>]+(?:property|name)=["']${escaped}["'][^>]+content=["']([^"']*)["'][^>]*>`,
      'i'
    );
    const matchA = html.match(regexA);
    if (matchA?.[1]) return decodeHtmlEntities(matchA[1]);

    const regexB = new RegExp(
      `<meta[^>]+content=["']([^"']*)["'][^>]+(?:property|name)=["']${escaped}["'][^>]*>`,
      'i'
    );
    const matchB = html.match(regexB);
    if (matchB?.[1]) return decodeHtmlEntities(matchB[1]);
  }
  return '';
}

async function tryFetchOEmbed(
  targetUrl: string,
  platform: string
): Promise<Partial<ParsedWebMetadata> | null> {
  let endpoint: string | null = null;
  if (platform === 'youtube') {
    endpoint = `https://www.youtube.com/oembed?url=${encodeURIComponent(targetUrl)}&format=json`;
  } else if (platform === 'x') {
    endpoint = `https://publish.twitter.com/oembed?url=${encodeURIComponent(targetUrl)}&omit_script=true`;
  }
  if (!endpoint) return null;

  try {
    const res = await fetch(endpoint, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      headers: { Accept: 'application/json' },
    });
    if (!res.ok) return null;
    const json = (await res.json()) as {
      title?: string;
      author_name?: string;
      provider_name?: string;
      thumbnail_url?: string;
      html?: string;
    };

    let textFromHtml = '';
    if (json.html) {
      textFromHtml = decodeHtmlEntities(
        json.html.replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ')
      ).slice(0, 400);
    }

    return {
      title: json.title?.trim() ?? '',
      authorName: json.author_name?.trim() ?? '',
      siteName: json.provider_name?.trim() ?? '',
      description: textFromHtml,
      imageUrl: sanitizeExternalUrl(json.thumbnail_url),
    };
  } catch {
    return null;
  }
}

/**
 * Tier 0 零 AI 成本保底解析器：透過官方 oEmbed 與 HTML OpenGraph 秒抓標題、作者、簡介與代表縮圖網址
 */
export async function fetchZeroAiWebMetadata(
  rawUrl: string,
  platform: string
): Promise<ParsedWebMetadata> {
  const empty: ParsedWebMetadata = {
    title: '',
    description: '',
    authorName: '',
    siteName: '',
    imageUrl: null,
  };

  if (!isSafePublicHttpUrl(rawUrl)) {
    return empty;
  }

  const oembed = await tryFetchOEmbed(rawUrl, platform);
  if (oembed && (oembed.title || oembed.description)) {
    return {
      title: oembed.title ?? '',
      description: oembed.description ?? '',
      authorName: oembed.authorName ?? '',
      siteName: oembed.siteName ?? '',
      imageUrl: oembed.imageUrl ?? null,
    };
  }

  try {
    const res = await fetch(rawUrl, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: 'follow',
      headers: {
        'User-Agent': 'LikeStashBot/1.2 (+https://likestash.app)',
        Accept: 'text/html,application/xhtml+xml',
      },
    });
    if (!res.ok || !res.body) return empty;

    const reader = res.body.getReader();
    const chunks: Uint8Array[] = [];
    let totalBytes = 0;

    while (totalBytes < MAX_HTML_BYTES) {
      const { done, value } = await reader.read();
      if (done || !value) break;
      chunks.push(value);
      totalBytes += value.byteLength;
    }
    await reader.cancel().catch(() => undefined);

    const html = Buffer.concat(chunks).toString('utf8');
    const titleTagMatch = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i);
    const fallbackTitle = titleTagMatch?.[1]
      ? decodeHtmlEntities(titleTagMatch[1].replace(/\s+/g, ' '))
      : '';

    const title =
      extractMetaContent(html, ['og:title', 'twitter:title']) || fallbackTitle;
    const description = extractMetaContent(html, [
      'og:description',
      'twitter:description',
      'description',
    ]);
    const siteName = extractMetaContent(html, ['og:site_name']);
    const authorName = extractMetaContent(html, [
      'author',
      'article:author',
      'twitter:creator',
    ]);
    const rawOgImage = extractMetaContent(html, [
      'og:image',
      'twitter:image',
      'twitter:image:src',
    ]);

    let resolvedImageUrl: string | null = null;
    if (rawOgImage) {
      try {
        const absolute = new URL(rawOgImage, rawUrl).toString();
        if (isSafePublicHttpUrl(absolute)) {
          resolvedImageUrl = absolute;
        }
      } catch {
        resolvedImageUrl = null;
      }
    }

    return {
      title: title.slice(0, 300),
      description: description.slice(0, 1000),
      authorName: authorName.slice(0, 200),
      siteName: siteName.slice(0, 120),
      imageUrl: resolvedImageUrl,
    };
  } catch {
    return empty;
  }
}

export async function downloadRemoteImageBuffer(
  imageUrl: string
): Promise<Buffer | null> {
  if (!isSafePublicHttpUrl(imageUrl)) return null;
  try {
    const res = await fetch(imageUrl, {
      signal: AbortSignal.timeout(FETCH_TIMEOUT_MS),
      redirect: 'follow',
    });
    if (!res.ok) return null;
    const arrayBuffer = await res.arrayBuffer();
    if (arrayBuffer.byteLength === 0 || arrayBuffer.byteLength > 2_500_000) {
      return null;
    }
    return Buffer.from(arrayBuffer);
  } catch {
    return null;
  }
}
