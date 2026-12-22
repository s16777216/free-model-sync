import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ALLOWED_MODALITIES,
  formatModality,
  matchesAllowedModalities,
  modality,
  parseModality,
} from '../modality.js';

const m = (value: string) => parseModality(value);

describe('modality', () => {
  it('正規化：去重、小寫、text 排第一，其餘依字母排序', () => {
    expect(formatModality(modality(['video', 'Image', 'text', 'image'], ['TEXT']))).toBe(
      'text+image+video->text',
    );
    expect(formatModality(m('image+text->text'))).toBe('text+image->text');
    expect(formatModality(modality([], []))).toBe('?->?');
  });

  it('格式錯誤時拋出錯誤', () => {
    expect(() => parseModality('text')).toThrow('格式錯誤');
    expect(() => parseModality('->text')).toThrow();
    expect(() => parseModality('a->b->c')).toThrow();
  });

  describe('預設白名單（支援即可）', () => {
    const allowed = DEFAULT_ALLOWED_MODALITIES;
    it.each([
      ['text->text', true],
      ['text+image->text', true],
      ['text+image+video->text', true],
      ['text+image+audio+video->text', true],
      ['text+file->text', true],
      ['text+audio->text+audio', false],
      ['text+image->text+audio', false],
      ['text+image->text+image', false],
      ['audio->text', false],
      ['text->audio', false],
      ['text->embedding', false],
      ['?->?', false],
    ])('%s → %s', (value, expected) => {
      const model = value === '?->?' ? modality([], []) : m(value);
      expect(matchesAllowedModalities(model, allowed)).toBe(expected);
    });
  });

  it('只允許看圖時，純文字模型不符合', () => {
    expect(matchesAllowedModalities(m('text->text'), ['text+image->text'])).toBe(false);
    expect(matchesAllowedModalities(m('text+image+video->text'), ['text+image->text'])).toBe(true);
  });

  it('白名單順序與大小寫不影響', () => {
    expect(matchesAllowedModalities(m('text+image->text'), ['IMAGE+Text->TEXT'])).toBe(true);
  });

  it('* 不過濾；空白名單用預設值', () => {
    expect(matchesAllowedModalities(m('text->audio'), ['*'])).toBe(true);
    expect(matchesAllowedModalities(m('text->text'), [])).toBe(true);
    expect(matchesAllowedModalities(m('text->audio'), [])).toBe(false);
  });

  it('白名單有格式錯誤的項目時拋出錯誤', () => {
    expect(() => matchesAllowedModalities(m('text->text'), ['text'])).toThrow('格式錯誤');
  });
});
