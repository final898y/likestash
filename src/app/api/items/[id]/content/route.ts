import { eq } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb, isDatabaseConfigured } from '@/db';
import { collectionItemContents, collectionItems } from '@/db/schema';
import { AuthGuardError, requireAdminSession } from '@/lib/auth';
import { signPrivateGcsUrl } from '@/lib/gcs';

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  try {
    // 嚴格紅線：未登入訪客絕對禁止讀取冷資料表或簽發 1600px 預覽大圖網址
    await requireAdminSession();

    if (!isDatabaseConfigured()) {
      return NextResponse.json(
        { ok: false, error: '資料庫尚未設定' },
        { status: 503 }
      );
    }

    const { id } = await context.params;
    const itemId = Number(id);
    if (!Number.isInteger(itemId) || itemId <= 0) {
      return NextResponse.json(
        { ok: false, error: '無效的項目 ID' },
        { status: 400 }
      );
    }

    const db = getDb();
    const [item, content] = await Promise.all([
      db.query.collectionItems.findFirst({
        where: eq(collectionItems.id, itemId),
      }),
      db.query.collectionItemContents.findFirst({
        where: eq(collectionItemContents.itemId, itemId),
      }),
    ]);

    if (!item) {
      return NextResponse.json(
        { ok: false, error: '找不到指定的收藏項目' },
        { status: 404 }
      );
    }

    const previewUrl =
      item.thumbnailStatus === 'done' && item.previewGcsPath
        ? await signPrivateGcsUrl(item.previewGcsPath)
        : null;

    return NextResponse.json({
      ok: true,
      itemId: item.id,
      previewUrl,
      content: content
        ? {
            contentFormat: content.contentFormat,
            rawText: content.rawText,
            rootText: content.rootText,
            caption: content.caption,
            mediaSummary: content.mediaSummary,
            transcript: content.transcript,
            transcriptTruncated: content.transcriptTruncated,
            locationName: content.locationName,
            onScreenText: content.onScreenText,
            savedCollections: content.savedCollections,
            hashtags: content.hashtags,
            mentions: content.mentions,
            extractedUrls: content.extractedUrls,
            extractedEntities: content.extractedEntities,
            extraPayload: content.extraPayload,
          }
        : null,
    });
  } catch (err) {
    if (err instanceof AuthGuardError) {
      return NextResponse.json(
        { ok: false, error: err.message },
        { status: err.status }
      );
    }
    return NextResponse.json(
      { ok: false, error: '讀取項目詳細內容失敗' },
      { status: 500 }
    );
  }
}
