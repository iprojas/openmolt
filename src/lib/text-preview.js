const PREVIEW_LENGTH = 140;
const graphemes = new Intl.Segmenter(undefined, { granularity: 'grapheme' });
const words = new Intl.Segmenter(undefined, { granularity: 'word' });

/**
 * Cut at a grapheme boundary and keep the last word whole when possible.
 * @param {string} content
 * @returns {{ text: string, isTruncated: boolean }}
 */
function getTextPreview(content) {
  // A grapheme can use several code units, so this is just a fast path.
  if (content.length <= PREVIEW_LENGTH) return { text: content, isTruncated: false };

  let count = 0;
  for (const { index } of graphemes.segment(content)) {
    if (count++ !== PREVIEW_LENGTH) continue;

    const remainder = content.slice(index);
    if (!remainder.trim()) return { text: content, isTruncated: false };

    const word = words.segment(content).containing(index);
    const boundary = word?.isWordLike && word.index > 0 && word.index < index ? word.index : index;
    return { text: content.slice(0, boundary).trimEnd() + '…', isTruncated: true };
  }

  return { text: content, isTruncated: false };
}

module.exports = { PREVIEW_LENGTH, getTextPreview };
