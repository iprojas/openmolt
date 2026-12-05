const { PREVIEW_LENGTH, getTextPreview } = require('../src/lib/text-preview');

describe('text previews', () => {
  const complete = 'x'.repeat(PREVIEW_LENGTH);

  test('leaves text around the preview boundary intact until content is omitted', () => {
    for (const text of [complete.slice(1), complete, complete + '\n   ', 'Una pausa…']) {
      expect(getTextPreview(text)).toEqual({ text, isTruncated: false });
    }
    expect(getTextPreview(complete + 'x')).toEqual({ text: complete + '…', isTruncated: true });
  });

  test('keeps a word whole when it crosses the boundary', () => {
    const prefix = 'a'.repeat(PREVIEW_LENGTH - 4);
    expect(getTextPreview(prefix + ' conversación')).toEqual({ text: prefix + '…', isTruncated: true });
  });

  test('counts complete emoji and decomposed characters', () => {
    const characters = '👩🏽‍💻a\u0301'.repeat(PREVIEW_LENGTH / 2);
    expect(getTextPreview(characters)).toEqual({ text: characters, isTruncated: false });
    expect(getTextPreview(characters + '🇨🇱')).toEqual({ text: characters + '…', isTruncated: true });
  });
});
