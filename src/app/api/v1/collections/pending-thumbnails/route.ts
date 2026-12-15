import { and, asc, eq, inArray } from 'drizzle-orm';
import { NextResponse } from 'next/server';
import { getDb, isDatabaseConfigured } from '@/db';
import { collectionItems } from '@/db/schema';
import { verifyMuseRequest } from '@/lib/muse-verify';

export async function GET(request: Request) {
  // 預設驗 Bearer API Key；GET 請求無 body，若附帶選填 HMAC 則以空字串計算 timestamp + "." + "" 簽章
  const verification = verifyMuseRequest(request.headers, '');
  if (!verification.ok) {
    return NextResponse.json(
      { ok: false, error: verification.error },
      { status: verification.status }
    );
  }

  if (!isDatabaseConfigured()) {
    return NextResponse.json(
      { ok: false, error: 'DATABASE_URL is not configured' },
      { status: 503 }
    );
  }

  const { searchParams } = new URL(request.url);
  const platform = searchParams.get('platform')?.trim().toLowerCase() ?? '';
  if (!platform || !/^[a-z0-9_-]+$/.test(platform)) {
    return NextResponse.json(
      { ok: false, error: 'Missing or invalid platform query parameter' },
      { status: 400 }
    );
  }

  const rawLimit = Number(searchParams.get('limit') ?? '100');
  const limit = Number.isFinite(rawLimit)
    ? Math.min(500, Math.max(1, Math.floor(rawLimit)))
    : 100;

  const db = getDb();
  const rows = await db
    .select({
      mediaId: collectionItems.externalId,
      thumbnailStatus: collectionItems.thumbnailStatus,
      attempts: collectionItems.thumbnailAttempts,
    })
    .from(collectionItems)
    .where(
      and(
        eq(collectionItems.platform, platform),
        inArray(collectionItems.thumbnailStatus, ['pending', 'failed'])
      )
    )
    .orderBy(asc(collectionItems.thumbnailAttempts), asc(collectionItems.id))
    .limit(limit);

  return NextResponse.json({
    ok: true,
    platform,
    count: rows.length,
    media_ids: rows.map((r) => r.mediaId),
    items: rows,
  });
}
