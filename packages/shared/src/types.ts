export type UserRole = 'ADMIN' | 'EDITOR' | 'VIEWER';

export type TrendStatus = 'NEW' | 'SCORED' | 'USED' | 'ARCHIVED';

export type DraftStatus = 'PENDING_REVIEW' | 'APPROVED' | 'REJECTED' | 'PUBLISHED';

export interface TrendPublic {
  id: string;
  headline: string;
  summary: string | null;
  sourceUrl: string | null;
  sourceName: string;
  score: number;
  scoreReason: string | null;
  status: TrendStatus;
  discoveredAt: string;
}

export type MediaType = 'IMAGE_PROMPT' | 'VIDEO_PROMPT';

export type MediaStatus = 'READY' | 'FAILED';

export type PublishStatus = 'PENDING' | 'PUBLISHED' | 'FAILED';

export interface MediaAssetPublic {
  id: string;
  draftId: string;
  type: MediaType;
  title: string;
  prompt: string;
  status: MediaStatus;
  createdAt: string;
}

export interface PublishedPostPublic {
  id: string;
  draftId: string;
  vkPostId: number | null;
  vkGroupId: string;
  status: PublishStatus;
  error: string | null;
  publishedAt: string | null;
  createdAt: string;
}

export interface ContentDraftPublic {
  id: string;
  trendId: string | null;
  title: string;
  body: string;
  status: DraftStatus;
  reviewedBy: string | null;
  reviewNote: string | null;
  createdAt: string;
  updatedAt: string;
  trend?: TrendPublic | null;
  mediaAssets?: MediaAssetPublic[];
  publishedPost?: PublishedPostPublic | null;
}

export interface UserPublic {
  id: string;
  email: string;
  name: string;
  role: UserRole;
  createdAt: string;
}

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
  expiresIn: number;
}

export interface ChatMessage {
  role: 'system' | 'user' | 'assistant';
  content: string;
}

export interface ChatCompletionRequest {
  model: string;
  messages: ChatMessage[];
  temperature?: number;
  maxTokens?: number;
}

export interface ChatCompletionResponse {
  id: string;
  model: string;
  content: string;
  usage: {
    promptTokens: number;
    completionTokens: number;
    totalTokens: number;
  };
}

export interface ApiErrorBody {
  error: {
    code: string;
    message: string;
    details?: unknown[];
  };
}

export class AppError extends Error {
  constructor(
    public readonly code: string,
    message: string,
    public readonly statusCode: number = 500,
    public readonly details?: unknown[],
  ) {
    super(message);
    this.name = 'AppError';
  }
}

export const ErrorCodes = {
  VALIDATION_ERROR: 'VALIDATION_ERROR',
  UNAUTHORIZED: 'UNAUTHORIZED',
  FORBIDDEN: 'FORBIDDEN',
  NOT_FOUND: 'NOT_FOUND',
  CONFLICT: 'CONFLICT',
  RATE_LIMITED: 'RATE_LIMITED',
  INTERNAL_ERROR: 'INTERNAL_ERROR',
  AI_SERVICE_ERROR: 'AI_SERVICE_ERROR',
} as const;
