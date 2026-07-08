import { RouterAIClient } from '@prepromo/ai-core';
import type { ChatCompletionRequest } from '@prepromo/shared';

export class ChatCompletionUseCase {
  constructor(private readonly routerAI: RouterAIClient) {}

  async execute(request: ChatCompletionRequest) {
    return this.routerAI.chatCompletion(request);
  }
}
