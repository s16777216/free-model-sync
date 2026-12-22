import { describe, expect, it } from 'vitest';
import { shortModelName } from '../model-name.js';

describe('shortModelName', () => {
  it.each([
    ['google/gemma-4-31b-it:free', 'gemma-4-31b-it'],
    ['~z-ai/glm-latest:free', 'glm-latest'],
    ['nvidia/nemotron-3.5-super-vl:free', 'nemotron-3.5-super-vl'],
    ['openai/gpt-oss-120b', 'gpt-oss-120b'],
    ['qwen/qwen3.8-27b', 'qwen3.8-27b'],
    ['openrouter/free', 'free'],
    ['nemotron-3.5-lightning-free', 'nemotron-3.5-lightning'],
    ['@cf/meta/llama-3.1-8b-instruct', 'llama-3.1-8b-instruct'],
    ['gemini-3.5-flash', 'gemini-3.5-flash'],
    ['llama-3.3-70b', 'llama-3.3-70b'],
    ['vendor/model:thinking', 'model:thinking'],
  ])('%s → %s', (id, expected) => {
    expect(shortModelName(id)).toBe(expected);
  });
});
