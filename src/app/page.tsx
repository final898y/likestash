import { CollectionWorkspace } from '@/components/CollectionWorkspace';
import type {
  ContentArchetype,
  ItemStatus,
  VisibilityMode,
} from '@/db/schema';
import { getAdminSession } from '@/lib/auth';
import { queryCollectionFeed, type ArchetypeFilter } from '@/lib/search';

export const dynamic = 'force-dynamic';

type RawSearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstParam(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0] ?? '';
  return val ?? '';
}

const VALID_ARCHETYPES = new Set<ContentArchetype | 'bookmark'>([
  'visual',
  'microblog',
  'video',
  'article',
  'repo',
  'bookmark',
]);
const VALID_STATUS = new Set<ItemStatus>([
  'inbox',
  'actionable',
  'reference',
  'archived',
]);
const VALID_VISIBILITY = new Set<VisibilityMode>(['public', 'private']);

export default async function HomePage(props: {
  searchParams: RawSearchParams;
}) {
  const [params, session] = await Promise.all([
    props.searchParams,
    getAdminSession(),
  ]);

  const platform = firstParam(params.platform).toLowerCase() || 'all';
  const rawArchetype = firstParam(params.archetype) as
    | ContentArchetype
    | 'bookmark';
  const archetype: ArchetypeFilter = VALID_ARCHETYPES.has(rawArchetype)
    ? rawArchetype
    : 'all';

  const categorySlug = firstParam(params.category) || 'all';
  const tag = firstParam(params.tag);
  const q = firstParam(params.q);
  const sortBy: 'collected' | 'posted' =
    firstParam(params.sort) === 'posted' ? 'posted' : 'collected';

  const rawStatus = firstParam(params.status) as ItemStatus;
  const status: ItemStatus | 'all' = VALID_STATUS.has(rawStatus)
    ? rawStatus
    : 'all';

  const rawVis = firstParam(params.visibility) as VisibilityMode;
  const visibility: VisibilityMode | 'all' = VALID_VISIBILITY.has(rawVis)
    ? rawVis
    : 'all';

  const starredOnly = firstParam(params.starred) === '1';

  // 已驗證管理員可選擇以 ?preview=public 檢視真實伺服器端隔離後的「公開書架」視角；
  // 未登入訪客永遠強制 effectiveIsAdmin = false，絕不外洩任何私密資料或簽署縮圖。
  const previewPublic =
    session.isAdmin && firstParam(params.preview) === 'public';
  const effectiveIsAdmin = session.isAdmin && !previewPublic;

  // 預設呈現三欄文具卡片牆（拍立得 / 目錄索引卡 / 牛皮紙書籤），亦支援切換為書目清單（list）
  const rawView = firstParam(params.view);
  const viewMode: 'wall' | 'list' = rawView === 'list' ? 'list' : 'wall';

  const rawPage = Number(firstParam(params.page) || '1');
  const page =
    Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;

  const feed = await queryCollectionFeed(
    {
      platform,
      archetype,
      categorySlug,
      tag,
      q,
      sortBy,
      status,
      visibility,
      starredOnly,
      viewMode,
      page,
    },
    effectiveIsAdmin
  );

  return (
    <CollectionWorkspace
      feed={feed}
      adminEmail={session.email}
      hasAdminSession={session.isAdmin}
      previewPublic={previewPublic}
      initialFilters={{
        platform,
        archetype,
        categorySlug,
        tag,
        q,
        sortBy,
        status,
        visibility,
        starredOnly,
        viewMode,
      }}
    />
  );
}
