import { CollectionWorkspace } from '@/components/CollectionWorkspace';
import type {
  ContentArchetype,
  ItemStatus,
  VisibilityMode,
} from '@/db/schema';
import { getAdminSession } from '@/lib/auth';
import { queryCollectionFeed } from '@/lib/search';

export const dynamic = 'force-dynamic';

type RawSearchParams = Promise<Record<string, string | string[] | undefined>>;

function firstParam(val: string | string[] | undefined): string {
  if (Array.isArray(val)) return val[0] ?? '';
  return val ?? '';
}

const VALID_ARCHETYPES = new Set<ContentArchetype>([
  'visual',
  'microblog',
  'video',
  'article',
  'repo',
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
  const rawArchetype = firstParam(params.archetype) as ContentArchetype;
  const archetype: ContentArchetype | 'all' = VALID_ARCHETYPES.has(
    rawArchetype
  )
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

  // 智慧檢視預設（Spec §6.2 #1）：Instagram / visual 原型預設卡片牆，Threads / 全部預設文字摘要清單
  const rawView = firstParam(params.view);
  const defaultView: 'wall' | 'list' =
    platform === 'instagram' || archetype === 'visual' ? 'wall' : 'list';
  const viewMode: 'wall' | 'list' =
    rawView === 'wall' || rawView === 'list' ? rawView : defaultView;

  const rawPage = Number(firstParam(params.page) || '1');
  const page = Number.isFinite(rawPage) && rawPage > 0 ? Math.floor(rawPage) : 1;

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
    session.isAdmin
  );

  return (
    <CollectionWorkspace
      feed={feed}
      adminEmail={session.email}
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
