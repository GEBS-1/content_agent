import { mkdir, writeFile } from 'node:fs/promises';
import { dirname, join, resolve } from 'node:path';
import { AppError, ErrorCodes } from '@prepromo/shared';

export interface RouterAIVideoConfig {
  apiKey: string;
  baseUrl?: string;
  model?: string;
  pollIntervalMs?: number;
  maxPollAttempts?: number;
}

export interface VideoGenerationRequest {
  prompt: string;
  aspectRatio?: '16:9' | '9:16' | '1:1';
  duration?: number;
  resolution?: '480p' | '720p';
}

export interface VideoGenerationResult {
  jobId: string;
  filePath: string;
  cost?: number;
}

interface VideoJobResponse {
  id: string;
  status: string;
  polling_url?: string;
  unsigned_urls?: string[];
  error?: string;
  usage?: { cost?: number };
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

export class RouterAIVideoClient {
  private readonly baseUrl: string;
  private readonly model: string;
  private readonly pollIntervalMs: number;
  private readonly maxPollAttempts: number;

  constructor(private readonly config: RouterAIVideoConfig) {
    this.baseUrl = config.baseUrl ?? 'https://routerai.ru/api/v1';
    this.model = config.model ?? 'x-ai/grok-imagine-video';
    this.pollIntervalMs = config.pollIntervalMs ?? 10_000;
    this.maxPollAttempts = config.maxPollAttempts ?? 60;
  }

  async generateAndDownload(
    request: VideoGenerationRequest,
    outputPath: string,
  ): Promise<VideoGenerationResult> {
    const job = await this.createJob(request);
    const completed = await this.pollUntilComplete(job.id);
    await mkdir(dirname(outputPath), { recursive: true });
    await this.downloadVideo(completed, outputPath);
    return {
      jobId: job.id,
      filePath: outputPath,
      cost: completed.usage?.cost,
    };
  }

  private async createJob(request: VideoGenerationRequest): Promise<VideoJobResponse> {
    const response = await fetch(`${this.baseUrl}/videos`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify({
        model: this.model,
        prompt: request.prompt,
        aspect_ratio: request.aspectRatio ?? '9:16',
        duration: request.duration ?? 4,
        resolution: request.resolution ?? '480p',
      }),
    });

    if (!response.ok) {
      const text = await response.text();
      throw new AppError(
        ErrorCodes.AI_SERVICE_ERROR,
        `RouterAI video create failed ${response.status}: ${text}`,
        502,
      );
    }

    const data = (await response.json()) as VideoJobResponse;
    if (!data.id) {
      throw new AppError(ErrorCodes.AI_SERVICE_ERROR, 'RouterAI video: no job id', 502);
    }
    return data;
  }

  private async pollUntilComplete(jobId: string): Promise<VideoJobResponse> {
    for (let attempt = 0; attempt < this.maxPollAttempts; attempt++) {
      const status = await this.getJob(jobId);

      if (status.status === 'completed') {
        return status;
      }

      if (status.status === 'failed' || status.status === 'cancelled' || status.status === 'expired') {
        throw new AppError(
          ErrorCodes.AI_SERVICE_ERROR,
          `RouterAI video job ${status.status}: ${status.error ?? 'unknown error'}`,
          502,
        );
      }

      await sleep(this.pollIntervalMs);
    }

    throw new AppError(
      ErrorCodes.AI_SERVICE_ERROR,
      `RouterAI video job ${jobId} timed out after polling`,
      504,
    );
  }

  private async getJob(jobId: string): Promise<VideoJobResponse> {
    const response = await fetch(`${this.baseUrl}/videos/${jobId}`, {
      headers: { Authorization: `Bearer ${this.config.apiKey}` },
    });

    if (!response.ok) {
      const text = await response.text();
      throw new AppError(
        ErrorCodes.AI_SERVICE_ERROR,
        `RouterAI video status failed ${response.status}: ${text}`,
        502,
      );
    }

    return (await response.json()) as VideoJobResponse;
  }

  private async downloadVideo(job: VideoJobResponse, outputPath: string): Promise<void> {
    const contentUrl =
      job.unsigned_urls?.[0] ?? `${this.baseUrl}/videos/${job.id}/content?index=0`;

    const response = await fetch(contentUrl, {
      headers: { Authorization: `Bearer ${this.config.apiKey}` },
    });

    if (!response.ok) {
      throw new AppError(
        ErrorCodes.AI_SERVICE_ERROR,
        `RouterAI video download failed ${response.status}`,
        502,
      );
    }

    const buffer = Buffer.from(await response.arrayBuffer());
    await writeFile(outputPath, buffer);
  }
}

export function defaultVideoStoragePath(draftId: string, assetId: string): string {
  const root = process.env.STORAGE_ROOT ?? resolve(process.cwd(), '../..');
  return join(root, 'storage', 'videos', draftId, `${assetId}.mp4`);
}
