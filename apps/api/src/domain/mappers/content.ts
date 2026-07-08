import type {
  ContentDraftPublic,
  DraftStatus,
  MediaAssetPublic,
  MediaStatus,
  MediaType,
  PublishStatus,
  PublishedPostPublic,
  TrendPublic,
  TrendStatus,
} from '@prepromo/shared';

export function toTrendPublic(trend: {
  id: string;
  headline: string;
  summary: string | null;
  sourceUrl: string | null;
  sourceName: string;
  score: number;
  scoreReason: string | null;
  status: string;
  discoveredAt: Date;
}): TrendPublic {
  return {
    id: trend.id,
    headline: trend.headline,
    summary: trend.summary,
    sourceUrl: trend.sourceUrl,
    sourceName: trend.sourceName,
    score: trend.score,
    scoreReason: trend.scoreReason,
    status: trend.status as TrendStatus,
    discoveredAt: trend.discoveredAt.toISOString(),
  };
}

export function toMediaPublic(asset: {
  id: string;
  draftId: string;
  type: string;
  title: string;
  prompt: string;
  status: string;
  createdAt: Date;
}): MediaAssetPublic {
  return {
    id: asset.id,
    draftId: asset.draftId,
    type: asset.type as MediaType,
    title: asset.title,
    prompt: asset.prompt,
    status: asset.status as MediaStatus,
    createdAt: asset.createdAt.toISOString(),
  };
}

export function toPublishedPublic(post: {
  id: string;
  draftId: string;
  vkPostId: number | null;
  vkGroupId: string;
  status: string;
  error: string | null;
  publishedAt: Date | null;
  createdAt: Date;
}): PublishedPostPublic {
  return {
    id: post.id,
    draftId: post.draftId,
    vkPostId: post.vkPostId,
    vkGroupId: post.vkGroupId,
    status: post.status as PublishStatus,
    error: post.error,
    publishedAt: post.publishedAt?.toISOString() ?? null,
    createdAt: post.createdAt.toISOString(),
  };
}

const draftInclude = {
  trend: true,
  mediaAssets: { orderBy: { createdAt: 'asc' as const } },
  publishedPost: true,
};

export type DraftWithRelations = {
  id: string;
  trendId: string | null;
  title: string;
  body: string;
  status: string;
  reviewedBy: string | null;
  reviewNote: string | null;
  createdAt: Date;
  updatedAt: Date;
  trend?: Parameters<typeof toTrendPublic>[0] | null;
  mediaAssets?: Parameters<typeof toMediaPublic>[0][];
  publishedPost?: Parameters<typeof toPublishedPublic>[0] | null;
};

export function toDraftPublic(draft: DraftWithRelations): ContentDraftPublic {
  return {
    id: draft.id,
    trendId: draft.trendId,
    title: draft.title,
    body: draft.body,
    status: draft.status as DraftStatus,
    reviewedBy: draft.reviewedBy,
    reviewNote: draft.reviewNote,
    createdAt: draft.createdAt.toISOString(),
    updatedAt: draft.updatedAt.toISOString(),
    trend: draft.trend ? toTrendPublic(draft.trend) : null,
    mediaAssets: draft.mediaAssets?.map(toMediaPublic),
    publishedPost: draft.publishedPost ? toPublishedPublic(draft.publishedPost) : null,
  };
}

export { draftInclude };
