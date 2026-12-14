'use server';

import { and, eq, inArray } from 'drizzle-orm';
import { revalidatePath } from 'next/cache';
import { z } from 'zod';
import { getDb } from '@/db';
import {
  categories,
  collectionItemContents,
  collectionItems,
  collectionItemTags,
  tags,
  type ItemStatus,
  type VisibilityMode,
} from '@/db/schema';
import { requireAdminSession } from '@/lib/auth';
import { isGcsConfigured, processAndUploadDualThumbnails } from '@/lib/gcs';
import {
  downloadRemoteImageBuffer,
  fetchZeroAiWebMetadata,
} from '@/lib/og-parser';
import {
  buildPrivateSearchText,
  buildPublicSearchText,
  upsertCollectionItem,
} from '@/lib/upsert-service';
import { inferUrlIdentity, sanitizeExternalUrl } from '@/lib/url-normalizer';

const UpdateSingleItemSchema = z.object({
  itemId: z.number().int().positive(),
  categorySlug: z.string().min(1).optional(),
  tags: z.array(z.string()).max(25).optional(),
  visibility: z.enum(['public', 'private']).optional(),
  status: z.enum(['inbox', 'actionable', 'reference', 'archived']).optional(),
  isStarred: z.boolean().optional(),
  isRead: z.boolean().optional(),
  userNote: z.string().max(10_000).optional(),
  title: z.string().max(500).optional(),
  summary: z.string().max(5_000).optional(),
  isUserLocked: z.boolean().optional(),
});

export async function updateItemAction(
  rawInput: z.infer<typeof UpdateSingleItemSchema>
): Promise<{ ok: boolean; error?: string }> {
  try {
    await requireAdminSession();
    const input = UpdateSingleItemSchema.parse(rawInput);
    const db = getDb();

    const existing = await db.query.collectionItems.findFirst({
      where: eq(collectionItems.id, input.itemId),
    });
    if (!existing) {
      return { ok: false, error: '找不到指定的收藏項目' };
    }

    let nextCategoryId = existing.categoryId;
    let nextCategoryName = '娛樂／生活／其他';
    if (input.categorySlug) {
      const cat = await db.query.categories.findFirst({
        where: eq(categories.slug, input.categorySlug),
      });
      if (cat) {
        nextCategoryId = cat.id;
        nextCategoryName = cat.name;
      }
    } else if (existing.categoryId) {
      const cat = await db.query.categories.findFirst({
        where: eq(categories.id, existing.categoryId),
      });
      if (cat) {
        nextCategoryName = cat.name;
      }
    }

    // 更新標籤（若有傳入 tags）
    let finalTagNames: string[];
    if (input.tags !== undefined) {
      const cleaned = Array.from(
        new Set(
          input.tags
            .map((t) => t.trim().slice(0, 64))
            .filter(Boolean)
        )
      );
      await db
        .delete(collectionItemTags)
        .where(eq(collectionItemTags.itemId, existing.id));

      for (const tagName of cleaned) {
        await db
          .insert(tags)
          .values({ name: tagName, origin: 'user' })
          .onConflictDoNothing({ target: tags.name });
      }

      if (cleaned.length > 0) {
        const tagRows = await db
          .select()
          .from(tags)
          .where(inArray(tags.name, cleaned));
        if (tagRows.length > 0) {
          await db
            .insert(collectionItemTags)
            .values(tagRows.map((t) => ({ itemId: existing.id, tagId: t.id })))
            .onConflictDoNothing();
        }
      }
      finalTagNames = cleaned;
    } else {
      const rows = await db
        .select({ name: tags.name })
        .from(collectionItemTags)
        .innerJoin(tags, eq(collectionItemTags.tagId, tags.id))
        .where(eq(collectionItemTags.itemId, existing.id));
      finalTagNames = rows.map((r) => r.name);
    }

    const nextTitle = input.title !== undefined ? input.title.trim() : existing.title;
    const nextSummary =
      input.summary !== undefined ? input.summary.trim() : existing.summary;
    const nextUserNote =
      input.userNote !== undefined ? input.userNote : existing.userNote;

    // 凡手動調整分類、標籤、可見度、標題、摘要或筆記，預設自動啟用 is_user_locked 防上游覆蓋
    const shouldAutoLock =
      input.categorySlug !== undefined ||
      input.tags !== undefined ||
      input.visibility !== undefined ||
      input.title !== undefined ||
      input.summary !== undefined ||
      input.userNote !== undefined;

    const nextLocked =
      input.isUserLocked !== undefined
        ? input.isUserLocked
        : shouldAutoLock || existing.isUserLocked;

    const content = await db.query.collectionItemContents.findFirst({
      where: eq(collectionItemContents.itemId, existing.id),
    });

    const publicSearchText = buildPublicSearchText({
      title: nextTitle,
      authorUsername: existing.authorUsername,
      authorName: existing.authorName,
      domain: existing.domain,
      categoryName: nextCategoryName,
      tagNames: finalTagNames,
      summary: nextSummary,
    });

    const privateSearchText = buildPrivateSearchText({
      publicSearchText,
      rawText: content?.rawText ?? '',
      rootText: content?.rootText ?? '',
      caption: content?.caption ?? '',
      mediaSummary: content?.mediaSummary ?? '',
      transcript: content?.transcript ?? '',
      locationName: content?.locationName ?? '',
      onScreenText: content?.onScreenText ?? [],
      extractedEntities: content?.extractedEntities ?? [],
      userNote: nextUserNote,
    });

    await db
      .update(collectionItems)
      .set({
        categoryId: nextCategoryId,
        visibility: (input.visibility ?? existing.visibility) as VisibilityMode,
        status: (input.status ?? existing.status) as ItemStatus,
        isStarred: input.isStarred ?? existing.isStarred,
        isRead: input.isRead ?? existing.isRead,
        userNote: nextUserNote,
        title: nextTitle,
        summary: nextSummary,
        isUserLocked: nextLocked,
        publicSearchText,
        privateSearchText,
        lastReviewedAt: new Date(),
        updatedAt: new Date(),
      })
      .where(eq(collectionItems.id, existing.id));

    revalidatePath('/');
    return { ok: true };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : '更新失敗',
    };
  }
}

const BulkUpdateSchema = z.object({
  itemIds: z.array(z.number().int().positive()).min(1).max(200),
  categorySlug: z.string().optional(),
  visibility: z.enum(['public', 'private']).optional(),
  status: z.enum(['inbox', 'actionable', 'reference', 'archived']).optional(),
  skipStarred: z.boolean().default(true),
});

export async function bulkUpdateItemsAction(
  rawInput: z.infer<typeof BulkUpdateSchema>
): Promise<{ ok: boolean; updatedCount: number; error?: string }> {
  try {
    await requireAdminSession();
    const input = BulkUpdateSchema.parse(rawInput);
    const db = getDb();

    let nextCategoryId: number | undefined;
    if (input.categorySlug) {
      const cat = await db.query.categories.findFirst({
        where: eq(categories.slug, input.categorySlug),
      });
      if (cat) nextCategoryId = cat.id;
    }

    const conditions = [inArray(collectionItems.id, input.itemIds)];
    // 封存等批次操作預設略過星號保護項目（Spec §6.1 BulkActionBar）
    if (input.skipStarred && input.status === 'archived') {
      conditions.push(eq(collectionItems.isStarred, false));
    }

    const updateSet: Partial<typeof collectionItems.$inferInsert> = {
      updatedAt: new Date(),
    };
    if (nextCategoryId !== undefined) {
      updateSet.categoryId = nextCategoryId;
      updateSet.isUserLocked = true;
    }
    if (input.visibility !== undefined) {
      updateSet.visibility = input.visibility;
      updateSet.isUserLocked = true;
    }
    if (input.status !== undefined) {
      updateSet.status = input.status;
    }

    const updated = await db
      .update(collectionItems)
      .set(updateSet)
      .where(and(...conditions))
      .returning({ id: collectionItems.id });

    revalidatePath('/');
    return { ok: true, updatedCount: updated.length };
  } catch (err) {
    return {
      ok: false,
      updatedCount: 0,
      error: err instanceof Error ? err.message : '批次更新失敗',
    };
  }
}

const QuickAddUrlSchema = z.object({
  url: z.string().min(4),
  categorySlug: z.string().optional(),
  visibility: z.enum(['public', 'private']).default('public'),
  tagsInput: z.string().optional(),
  note: z.string().max(5_000).optional(),
});

export async function quickAddUrlAction(
  rawInput: z.infer<typeof QuickAddUrlSchema>
): Promise<{ ok: boolean; itemId?: number; title?: string; error?: string }> {
  try {
    await requireAdminSession();
    const input = QuickAddUrlSchema.parse(rawInput);
    const safeUrl = sanitizeExternalUrl(input.url);
    if (!safeUrl) {
      return { ok: false, error: '請輸入有效的 https:// 或 http:// 網址' };
    }

    const identity = inferUrlIdentity(safeUrl);
    const og = await fetchZeroAiWebMetadata(safeUrl, identity.platform);
    const hasImage = Boolean(og.imageUrl);
    const tagList = (input.tagsInput ?? '')
      .split(/[,，\s]+/)
      .map((t) => t.trim())
      .filter(Boolean)
      .slice(0, 15);

    const resolvedTitle = og.title || identity.domain || safeUrl;
    const resolvedSummary = og.description || resolvedTitle;

    const upserted = await upsertCollectionItem({
      platform: identity.platform,
      externalId: identity.externalId,
      ingestSource: 'quick_url',
      contentArchetype: identity.contentArchetype,
      url: safeUrl,
      title: resolvedTitle,
      authorName: og.authorName || og.siteName,
      mediaType: hasImage ? 'IMAGE' : 'TEXT_ONLY',
      mediaCount: hasImage ? 1 : 0,
      collectedAt: new Date(),
      collectedSortKey: new Date().toISOString(),
      collectionPrecision: 'exact_observed',
      platformMetadata: og.siteName ? { site_name: og.siteName } : {},
      aiStatus: 'pending',
      thumbnailStatus: hasImage ? 'pending' : 'missing',
      categorySlug: input.categorySlug,
      tags: tagList,
      summary: resolvedSummary,
      visibility: input.visibility,
      status: 'inbox',
      note: input.note,
      content: {
        caption: og.description,
      },
    });

    if (og.imageUrl && isGcsConfigured()) {
      const imgBuf = await downloadRemoteImageBuffer(og.imageUrl);
      if (imgBuf) {
        try {
          const uploaded = await processAndUploadDualThumbnails({
            platform: identity.platform,
            externalId: identity.externalId,
            fileBuffer: imgBuf,
            strictMaxDimension: false,
          });
          const db = getDb();
          await db
            .update(collectionItems)
            .set({
              thumbnailStatus: 'done',
              previewGcsPath: uploaded.previewGcsPath,
              thumbnailGcsPath: uploaded.thumbnailGcsPath,
              thumbnailWidth: uploaded.width,
              thumbnailHeight: uploaded.height,
              thumbnailBytes: uploaded.bytes,
              thumbnailContentType: uploaded.contentType,
              thumbnailFetchedAt: new Date(),
            })
            .where(eq(collectionItems.id, upserted.itemId));
        } catch {
          // 忽略遠端縮圖擷取異常
        }
      }
    }

    revalidatePath('/');
    return {
      ok: true,
      itemId: upserted.itemId,
      title: resolvedTitle,
    };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : '快速新增網址失敗',
    };
  }
}

export async function exportItemsMarkdownAction(
  itemIds: number[]
): Promise<{ ok: boolean; markdown?: string; error?: string }> {
  try {
    await requireAdminSession();
    const cleanIds = itemIds.filter((id) => Number.isInteger(id) && id > 0).slice(0, 200);
    if (cleanIds.length === 0) {
      return { ok: false, error: '請先勾選至少一則收藏項目' };
    }

    const db = getDb();
    const rows = await db
      .select({
        item: collectionItems,
        categoryName: categories.name,
        content: collectionItemContents,
      })
      .from(collectionItems)
      .leftJoin(categories, eq(collectionItems.categoryId, categories.id))
      .leftJoin(
        collectionItemContents,
        eq(collectionItemContents.itemId, collectionItems.id)
      )
      .where(inArray(collectionItems.id, cleanIds));

    const lines: string[] = [
      `# LikeStash 知識收藏匯出 (${new Date().toISOString().slice(0, 10)})`,
      '',
      `共匯出 **${rows.length}** 則收藏項目`,
      '',
      '---',
      '',
    ];

    for (const r of rows) {
      const it = r.item;
      const heading =
        it.title ||
        it.summary.slice(0, 60) ||
        `${it.platform.toUpperCase()} #${it.externalId}`;
      lines.push(`## ${heading}`);
      lines.push('');
      lines.push(`- **平台**：\`${it.platform}\` (${it.contentArchetype})`);
      lines.push(`- **分類**：${r.categoryName ?? '未分類'}`);
      lines.push(`- **可見度**：\`${it.visibility}\` | **狀態**：\`${it.status}\``);
      if (it.authorName || it.authorUsername) {
        lines.push(
          `- **作者**：${it.authorName || it.authorUsername}${
            it.authorUsername ? ` (@${it.authorUsername})` : ''
          }`
        );
      }
      if (it.url) {
        lines.push(`- **原文連結**：${it.url}`);
      }
      lines.push('');
      if (it.summary) {
        lines.push(`### AI 繁中重點摘要`);
        lines.push(it.summary);
        lines.push('');
      }
      if (it.userNote) {
        lines.push(`### 個人筆記`);
        lines.push(it.userNote);
        lines.push('');
      }
      const fullText = r.content?.rawText || r.content?.caption || '';
      if (fullText) {
        lines.push(`### 完整內文`);
        lines.push(fullText);
        lines.push('');
      }
      if (r.content?.transcript) {
        lines.push(`### 影音逐字稿`);
        lines.push(r.content.transcript);
        lines.push('');
      }
      lines.push('---');
      lines.push('');
    }

    return { ok: true, markdown: lines.join('\n') };
  } catch (err) {
    return {
      ok: false,
      error: err instanceof Error ? err.message : '匯出 Markdown 失敗',
    };
  }
}
