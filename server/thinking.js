/**
 * Strip model "thinking" blocks from visible reply text.
 *
 * Most providers keep chain-of-thought in a separate field (`delta.reasoning`,
 * Anthropic `thinking` blocks, ...), which the stream parser already ignores.
 * Some models and OpenAI-compatible upstreams inline that reasoning in
 * `content` wrapped in XML-like think/thinking/thought/reasoning tags. Nova
 * should only ever show and store the real reply, so those blocks are removed
 * here — including tags split across stream chunks and unclosed trailing
 * blocks.
 */

const TAG_NAMES = ['think', 'thinking', 'thought', 'reasoning'];
const ANY_TAG_RE = /<\s*(\/?)\s*(?:think|thinking|thought|reasoning)\b[^>]*>/i;
const MAX_TAG_LEN = '<reasoning></reasoning>'.length;

const TAG_STRINGS = TAG_NAMES.flatMap((name) => [`<${name}>`, `</${name}>`]).map((t) => t.toLowerCase());

/** Length of the longest suffix of `str` that could be the start of a tag. */
function partialTagLen(str, tags) {
  if (!str) return 0;
  const tail = str.slice(-MAX_TAG_LEN).toLowerCase();
  let best = 0;
  for (const tag of tags) {
    const max = Math.min(tail.length, tag.length - 1);
    for (let k = max; k > best; k--) {
      if (tail.endsWith(tag.slice(0, k))) {
        best = k;
        break;
      }
    }
  }
  return best;
}

/** Incremental filter for streamed `content` deltas. */
export function createThinkStripper() {
  let buf = '';
  // Nesting depth of hidden think-tag blocks (0 = visible).
  let depth = 0;
  let emittedAny = false;

  const visible = (str) => {
    if (!str) return '';
    if (!emittedAny) {
      // Drop leading whitespace/newlines (including before an initial think
      // block) so the reply starts clean; internal spacing is preserved.
      str = str.replace(/^\s+/, '');
      if (!str) return '';
      emittedAny = true;
    }
    return str;
  };

  return {
    /** Feed a content delta; returns only the visible reply text. */
    feed(chunk) {
      if (chunk === undefined || chunk === null || chunk === '') return '';
      buf += String(chunk);
      let out = '';
      // Each iteration either consumes a complete tag or exits the loop.
      for (let guard = 0; guard < 1000; guard++) {
        if (depth > 0) {
          // Hidden: only balanced think-like tags matter; everything else is
          // dropped. Nested blocks increment depth.
          const m = ANY_TAG_RE.exec(buf);
          if (m) {
            const closing = m[1] === '/';
            buf = buf.slice(m.index + m[0].length);
            if (closing) {
              depth = Math.max(0, depth - 1);
            } else {
              depth += 1;
            }
            continue;
          }
          const keep = partialTagLen(buf, TAG_STRINGS);
          buf = keep ? buf.slice(-keep) : '';
          break;
        }
        const m = ANY_TAG_RE.exec(buf);
        if (m) {
          out += visible(buf.slice(0, m.index));
          const closing = m[1] === '/';
          buf = buf.slice(m.index + m[0].length);
          if (!closing) {
            depth = 1;
          }
          continue;
        }
        const keep = partialTagLen(buf, TAG_STRINGS);
        const ready = keep ? buf.slice(0, -keep) : buf;
        out += visible(ready);
        buf = keep ? buf.slice(-keep) : '';
        break;
      }
      return out;
    },

    /** Flush at end of stream; unclosed hidden blocks are dropped. */
    flush() {
      if (depth > 0) {
        buf = '';
        depth = 0;
        return '';
      }
      let rest = buf;
      buf = '';
      const keep = partialTagLen(rest, TAG_STRINGS);
      if (keep > 0) rest = rest.slice(0, -keep);
      return visible(rest);
    },
  };
}

/** Remove all think blocks from a complete string (non-streaming replies). */
export function stripThinkBlocks(text) {
  const stripper = createThinkStripper();
  return (stripper.feed(String(text ?? '')) + stripper.flush()).trim();
}
