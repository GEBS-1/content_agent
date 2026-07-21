import { AppError, ErrorCodes } from '@prepromo/shared';
import { RouterAIClient } from './router-ai-client.js';
import type { RouterAIConfig } from './router-ai-client.js';

export interface RouterAIAudioConfig extends RouterAIConfig {
  audioModel?: string;
  fallbackSttModel?: string;
  summaryModel?: string;
}

export interface TranscribeAudioRequest {
  audio: Buffer;
  format: string;
  language?: string;
}

interface ChatAudioResponse {
  choices?: Array<{ message?: { content?: string } }>;
}

interface SttResponse {
  text?: string;
}

const REFUSAL_MARKERS = [
  'загрузите аудио',
  'предоставьте ссылку',
  'не могу выполнить транскрип',
  'please upload',
  'upload the audio',
];

function looksLikeRefusal(text: string): boolean {
  const t = text.trim().toLowerCase();
  if (!t || t.length < 3) return true;
  return REFUSAL_MARKERS.some((m) => t.includes(m));
}

export class RouterAIAudioClient {
  private readonly baseUrl: string;
  private readonly audioModel: string;
  private readonly fallbackSttModel: string;
  private readonly summaryModel: string;
  private readonly textClient: RouterAIClient;

  constructor(private readonly config: RouterAIAudioConfig) {
    this.baseUrl = config.baseUrl ?? 'https://routerai.ru/api/v1';
    this.audioModel = config.audioModel ?? 'openai/gpt-audio-mini';
    this.fallbackSttModel = config.fallbackSttModel ?? 'openai/whisper-large-v3';
    this.summaryModel = config.summaryModel ?? 'openai/gpt-4o-mini';
    this.textClient = new RouterAIClient(config);
  }

  async transcribe(request: TranscribeAudioRequest): Promise<string> {
    const format = request.format.toLowerCase().replace(/^\./, '');
    const base64 = request.audio.toString('base64');

    const viaAudioModel = await this.transcribeViaChatModel(base64, format, request.language);
    if (viaAudioModel && !looksLikeRefusal(viaAudioModel)) {
      return viaAudioModel.trim();
    }

    const viaStt = await this.transcribeViaSttEndpoint(base64, format, request.language);
    if (viaStt?.trim()) return viaStt.trim();

    throw new AppError(
      ErrorCodes.AI_SERVICE_ERROR,
      'Не удалось расшифровать аудио (gpt-audio-mini и fallback STT)',
      502,
    );
  }

  private async transcribeViaChatModel(
    base64: string,
    format: string,
    language?: string,
  ): Promise<string | null> {
    const langHint = language ? ` Язык: ${language}.` : '';
    const body = {
      model: this.audioModel,
      temperature: 0,
      messages: [
        {
          role: 'system',
          content:
            'Ты движок транскрибации. Верни ТОЛЬКО дословный текст речи из аудио, без вступлений и комментариев.' +
            langHint,
        },
        {
          role: 'user',
          content: [
            { type: 'text', text: 'Транскрипция:' },
            { type: 'input_audio', input_audio: { data: base64, format } },
          ],
        },
      ],
    };

    const response = await fetch(`${this.baseUrl}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text();
      console.warn(`[audio] chat transcribe failed ${response.status}: ${text.slice(0, 200)}`);
      return null;
    }

    const data = (await response.json()) as ChatAudioResponse;
    return data.choices?.[0]?.message?.content ?? null;
  }

  private async transcribeViaSttEndpoint(
    base64: string,
    format: string,
    language?: string,
  ): Promise<string | null> {
    const body: Record<string, unknown> = {
      model: this.fallbackSttModel,
      input_audio: { data: base64, format },
    };
    if (language) body.language = language;

    const response = await fetch(`${this.baseUrl}/audio/transcriptions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${this.config.apiKey}`,
      },
      body: JSON.stringify(body),
    });

    if (!response.ok) {
      const text = await response.text();
      console.warn(`[audio] STT fallback failed ${response.status}: ${text.slice(0, 200)}`);
      return null;
    }

    const data = (await response.json()) as SttResponse;
    return data.text ?? null;
  }

  async summarizeTranscript(transcript: string): Promise<string> {
    const completion = await this.textClient.chatCompletion({
      model: this.summaryModel,
      temperature: 0.3,
      maxTokens: 1200,
      messages: [
        {
          role: 'system',
          content:
            'Сделай краткий структурированный отчёт по транскрипту на русском: суть, ключевые тезисы (маркированный список), решения/задачи если есть, риски/вопросы. Без воды.',
        },
        {
          role: 'user',
          content: `Транскрипт:\n\n${transcript.slice(0, 12000)}`,
        },
      ],
    });
    return (completion.content ?? '').trim() || 'Отчёт пуст — в транскрипте мало содержания.';
  }
}
