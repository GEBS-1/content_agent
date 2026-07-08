import { describe, expect, it } from 'vitest';
import { buildPersonalitySystemPrompt, DEFAULT_PERSONALITY } from './config.js';

describe('buildPersonalitySystemPrompt', () => {
  it('includes brand name and tone', () => {
    const prompt = buildPersonalitySystemPrompt();
    expect(prompt).toContain(DEFAULT_PERSONALITY.brandName);
    expect(prompt).toContain('монетиз');
  });
});
