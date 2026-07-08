export const QUEUE_NAMES = {
  CONTENT_PIPELINE: 'content-pipeline',
} as const;

export const JOB_NAMES = {
  DISCOVER_TRENDS: 'discover-trends',
  GENERATE_CONTENT: 'generate-content',
  GENERATE_MEDIA: 'generate-media',
  PUBLISH_CONTENT: 'publish-content',
  RUN_PIPELINE: 'run-pipeline',
  REWRITE_DRAFT: 'rewrite-draft',
  NEXT_TOPIC: 'next-topic',
} as const;

export type PipelineJobName = (typeof JOB_NAMES)[keyof typeof JOB_NAMES];

export interface DiscoverTrendsJobData {
  triggeredBy?: string;
}

export interface GenerateContentJobData {
  triggeredBy?: string;
}

export interface GenerateMediaJobData {
  triggeredBy?: string;
  draftId?: string;
}

export interface PublishContentJobData {
  triggeredBy?: string;
  draftId?: string;
}

export interface RunPipelineJobData {
  triggeredBy?: string;
}

export interface RewriteDraftJobData {
  triggeredBy?: string;
  draftId: string;
  feedback?: string;
}

export interface NextTopicJobData {
  triggeredBy?: string;
  draftId: string;
}

export type PipelineJobData =
  | DiscoverTrendsJobData
  | GenerateContentJobData
  | GenerateMediaJobData
  | PublishContentJobData
  | RunPipelineJobData
  | RewriteDraftJobData
  | NextTopicJobData;
