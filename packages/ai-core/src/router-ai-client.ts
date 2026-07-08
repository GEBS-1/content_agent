import type { ChatCompletionRequest, ChatCompletionResponse } from '@prepromo/shared';
import { AppError, ErrorCodes } from '@prepromo/shared';

export interface RouterAIConfig {
  apiKey: string;
  baseUrl?: string;
  timeoutMs?: number;
  maxRetries?: number;
}

interface RouterAIChatResponse {
  id: string;
  model: string;
  choices: Array<{
    message: { role: string; content: string };
    finish_reason: string;
  }>;
  usage?: {
    prompt_tokens: number;
    completion_tokens: number;
    total_tokens: number;
  };
}

export class RouterAIClient {
  private readonly baseUrl: string;
  private readonly timeoutMs: number;
  private readonly maxRetries: number;

  constructor(private readonly config: RouterAIConfig) {
    this.baseUrl = config.baseUrl ?? 'https://routerai.ru/api/v1';
    this.timeoutMs = config.timeoutMs ?? 60_000;
    this.maxRetries = config.maxRetries ?? 3;
  }

  async chatCompletion(request: ChatCompletionRequest): Promise<ChatCompletionResponse> {
    const body = {
      model: request.model,
      messages: request.messages,
      temperature: request.temperature ?? 0.7,
      max_tokens: request.maxTokens ?? 1024,
    };

    let lastError: Error | undefined;

    for (let attempt = 0; attempt < this.maxRetries; attempt++) {
      try {
        const controller = new AbortController();
        const timeout = setTimeout(() => controller.abort(), this.timeoutMs);

        const response = await fetch(`${this.baseUrl}/chat/completions`, {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${this.config.apiKey}`,
          },
          body: JSON.stringify(body),
          signal: controller.signal,
        });

        clearTimeout(timeout);

        if (!response.ok) {
          const errorText = await response.text();
          throw new AppError(
            ErrorCodes.AI_SERVICE_ERROR,
            `RouterAI returned ${response.status}: ${errorText}`,
            502,
          );
        }

        const data = (await response.json()) as RouterAIChatResponse;
        const choice = data.choices[0];

        if (!choice) {
          throw new AppError(ErrorCodes.AI_SERVICE_ERROR, 'RouterAI returned empty choices', 502);
        }

        return {
          id: data.id,
          model: data.model,
          content: choice.message.content,
          usage: {
            promptTokens: data.usage?.prompt_tokens ?? 0,
            completionTokens: data.usage?.completion_tokens ?? 0,
            totalTokens: data.usage?.total_tokens ?? 0,
          },
        };
      } catch (error) {
        lastError = error instanceof Error ? error : new Error(String(error));
        if (error instanceof AppError) throw error;
        if (attempt < this.maxRetries - 1) {
          await sleep(2 ** attempt * 500);
        }
      }
    }

    throw new AppError(
      ErrorCodes.AI_SERVICE_ERROR,
      `RouterAI request failed after ${this.maxRetries} attempts: ${lastError?.message}`,
      502,
    );
  }
}

function sleep(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}
