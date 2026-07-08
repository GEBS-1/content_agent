import { readFile, stat } from 'node:fs/promises';
import { basename } from 'node:path';
import { AppError, ErrorCodes } from '@prepromo/shared';

export interface VKConfig {
  accessToken: string;
  groupId: string;
  apiVersion?: string;
}

interface VKApiResponse<T> {
  response?: T;
  error?: { error_code: number; error_msg: string };
}

export interface VKPublishResult {
  postId: number;
}

export interface VKUploadedVideo {
  ownerId: number;
  videoId: number;
  attachment: string;
}

export class VKClient {
  private readonly apiVersion: string;
  private readonly baseUrl = 'https://api.vk.com/method';

  constructor(private readonly config: VKConfig) {
    this.apiVersion = config.apiVersion ?? '5.199';
  }

  isConfigured(): boolean {
    return Boolean(this.config.accessToken && this.config.groupId);
  }

  private getGroupId(): number {
    return Math.abs(parseInt(this.config.groupId.replace(/^-/, ''), 10));
  }

  /** owner_id for groups must be negative */
  private getOwnerId(): number {
    return -this.getGroupId();
  }

  async publishPost(message: string, videoPath?: string): Promise<VKPublishResult> {
    if (!this.isConfigured()) {
      throw new AppError(ErrorCodes.INTERNAL_ERROR, 'VK API is not configured (VK_ACCESS_TOKEN, VK_GROUP_ID)', 503);
    }

    const attachments: string[] = [];
    if (videoPath) {
      const uploaded = await this.uploadVideo(videoPath, basename(videoPath));
      attachments.push(uploaded.attachment);
    }

    const params = new URLSearchParams({
      access_token: this.config.accessToken,
      v: this.apiVersion,
      owner_id: String(this.getOwnerId()),
      from_group: '1',
      message,
    });

    if (attachments.length > 0) {
      params.set('attachments', attachments.join(','));
    }

    const data = await this.callApi<{ post_id: number }>('wall.post', params);
    const postId = data.post_id;
    if (!postId) {
      throw new AppError(ErrorCodes.INTERNAL_ERROR, 'VK API returned no post_id', 502);
    }

    return { postId };
  }

  async uploadVideo(filePath: string, title: string): Promise<VKUploadedVideo> {
    const fileStat = await stat(filePath);
    if (!fileStat.isFile()) {
      throw new AppError(ErrorCodes.VALIDATION_ERROR, `Video file not found: ${filePath}`, 400);
    }

    const saveParams = new URLSearchParams({
      access_token: this.config.accessToken,
      v: this.apiVersion,
      group_id: String(this.getGroupId()),
      name: title.slice(0, 128),
      description: title.slice(0, 5000),
      wallpost: '0',
      is_private: '0',
    });

    const saveResult = await this.callApi<{
      upload_url: string;
      video_id: number;
      owner_id: number;
    }>('video.save', saveParams);

    if (!saveResult.upload_url || !saveResult.video_id) {
      throw new AppError(ErrorCodes.INTERNAL_ERROR, 'VK video.save returned incomplete response', 502);
    }

    const fileBuffer = await readFile(filePath);
    const uploadForm = new FormData();
    uploadForm.append('video_file', new Blob([fileBuffer], { type: 'video/mp4' }), basename(filePath));

    const uploadResponse = await fetch(saveResult.upload_url, {
      method: 'POST',
      body: uploadForm,
    });

    if (!uploadResponse.ok) {
      const text = await uploadResponse.text();
      throw new AppError(
        ErrorCodes.INTERNAL_ERROR,
        `VK video upload failed ${uploadResponse.status}: ${text}`,
        502,
      );
    }

    const ownerId = saveResult.owner_id;
    const videoId = saveResult.video_id;

    return {
      ownerId,
      videoId,
      attachment: `video${ownerId}_${videoId}`,
    };
  }

  private async callApi<T>(method: string, params: URLSearchParams): Promise<T> {
    const response = await fetch(`${this.baseUrl}/${method}`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: params.toString(),
    });

    if (!response.ok) {
      throw new AppError(ErrorCodes.INTERNAL_ERROR, `VK API HTTP ${response.status}`, 502);
    }

    const data = (await response.json()) as VKApiResponse<T>;
    if (data.error) {
      throw new AppError(
        ErrorCodes.INTERNAL_ERROR,
        `VK API error ${data.error.error_code}: ${data.error.error_msg}`,
        502,
      );
    }

    if (!data.response) {
      throw new AppError(ErrorCodes.INTERNAL_ERROR, `VK API ${method} returned empty response`, 502);
    }

    return data.response;
  }
}
