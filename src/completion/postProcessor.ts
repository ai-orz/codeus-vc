import { CompletionContext } from '../context/contextEngine';
import { CodeusSettings } from '../config/settings';

const EXPLANATION_PREFIX = /^(Here(?:'s| is)|Completion|Code|Suggested code|You can use)\s*:?[ \t]*/i;
const STOP_MARKERS = ['```', '</code>', '<|', '\n\n// Explanation', '\n\n# Explanation'];

export class PostProcessor {
  clean(raw: string, context: CompletionContext, settings: CodeusSettings): string {
    const leadingWhitespace = raw.match(/^\s*/)?.[0] ?? '';
    let text = normalizeNewlines(raw).trimEnd();
    text = stripMarkdownFences(text);
    text = stripLeadingPrefix(text, context.prefix);
    text = stripDuplicatePrefixTail(text, context.prefix);
    text = stripCommonExplanations(text);
    text = cutAtStopMarkers(text);

    if (!settings.multilineCompletions) {
      text = text.split(/\r?\n/, 1)[0] ?? '';
    }

    text = trimToBalancedBoundary(text);
    text = removeDuplicateSuffixStart(text, context.suffix);
    text = normalizeIndentation(text, context, leadingWhitespace);
    text = trimDanglingTail(text);

    return text.trimEnd();
  }
}

function normalizeNewlines(value: string): string {
  return value.replace(/\r\n/g, '\n');
}

function stripMarkdownFences(value: string): string {
  return value.replace(/^```[\w-]*\s*/i, '').replace(/```$/i, '').trim();
}

function stripLeadingPrefix(value: string, prefix: string): string {
  const tail = prefix.slice(-Math.min(prefix.length, 200));
  return tail && value.startsWith(tail) ? value.slice(tail.length) : value;
}

function stripDuplicatePrefixTail(value: string, prefix: string): string {
  if (!value) {
    return value;
  }

  const prefixTail = prefix.slice(-Math.min(prefix.length, 80));
  const maxOverlap = Math.min(prefixTail.length, value.length, 80);
  for (let length = maxOverlap; length >= 1; length -= 1) {
    const overlap = value.slice(0, length);
    if (!prefixTail.endsWith(overlap)) {
      continue;
    }

    if (length >= 2 || /^[\s:;,.!?)}\]>'"`]+$/.test(overlap)) {
      return value.slice(length);
    }
  }

  return value;
}

function stripCommonExplanations(value: string): string {
  return value.replace(EXPLANATION_PREFIX, '');
}

function cutAtStopMarkers(value: string): string {
  let result = value;
  for (const marker of STOP_MARKERS) {
    const index = result.indexOf(marker);
    if (index > 0) {
      result = result.slice(0, index);
    }
  }
  return result;
}

function removeDuplicateSuffixStart(value: string, suffix: string): string {
  const trimmedSuffix = suffix.trimStart();
  if (!trimmedSuffix) {
    return value;
  }

  const maxOverlap = Math.min(value.length, trimmedSuffix.length, 80);
  for (let length = maxOverlap; length >= 6; length -= 1) {
    if (value.endsWith(trimmedSuffix.slice(0, length))) {
      return value.slice(0, -length).trimEnd();
    }
  }

  return value;
}

function normalizeIndentation(value: string, context: CompletionContext, originalLeadingWhitespace: string): string {
  if (!value.includes('\n')) {
    return value.trimStart();
  }

  const lines = value.split('\n');
  const nonEmptyLines = lines.filter((line) => line.trim().length > 0);
  if (nonEmptyLines.length === 0) {
    return value.trim();
  }

  const firstContentIndex = lines.findIndex((line) => line.trim().length > 0);
  const firstLine = lines[firstContentIndex] ?? '';
  const firstLineIndent = getIndent(firstLine);
  const firstLineContent = firstLine.slice(firstLineIndent.length);
  const sharedIndent = getSharedIndent(nonEmptyLines.map((line) => getIndent(line)));
  const startOnNewLine = shouldStartOnNewLine(value, context, firstLineIndent, firstLineContent);
  const newLineBaseIndent = startOnNewLine
    ? getNewLineBaseIndent(context, firstLineIndent, firstLineContent, sharedIndent, originalLeadingWhitespace)
    : context.indentation;

  const normalizedLines = lines.map((line, index) => {
    if (line.trim().length === 0) {
      return '';
    }

    const currentIndent = getIndent(line);
    const relativeIndent = removeSharedIndent(currentIndent, sharedIndent);
    const content = line.slice(currentIndent.length);

    if (index === firstContentIndex) {
      return startOnNewLine ? `${newLineBaseIndent}${relativeIndent}${content}` : content;
    }

    return `${newLineBaseIndent}${relativeIndent}${content}`;
  });

  const firstOutput = normalizedLines[firstContentIndex] ?? '';
  const trailingLines = normalizedLines.slice(firstContentIndex + 1);
  return `${startOnNewLine ? '\n' : ''}${[firstOutput, ...trailingLines].join('\n')}`.replace(/^\n{2,}/, '\n');
}

function getIndent(line: string): string {
  const match = line.match(/^[ \t]*/);
  return match?.[0] ?? '';
}

function getSharedIndent(indents: string[]): string {
  if (indents.length === 0) {
    return '';
  }

  let shared = indents[0] ?? '';
  for (const indent of indents.slice(1)) {
    while (shared && !indent.startsWith(shared)) {
      shared = shared.slice(0, -1);
    }
  }

  return shared;
}

function removeSharedIndent(currentIndent: string, baseIndent: string): string {
  let index = 0;
  while (index < currentIndent.length && index < baseIndent.length && currentIndent[index] === baseIndent[index]) {
    index += 1;
  }
  return currentIndent.slice(index);
}

function shouldStartOnNewLine(
  value: string,
  context: CompletionContext,
  firstLineIndent: string,
  firstLineContent: string
): boolean {
  const linePrefix = getCurrentLinePrefix(context.prefix);
  if (!linePrefix.trim()) {
    return false;
  }

  if (/^\s*\n/.test(value)) {
    return true;
  }

  if (firstLineIndent.length > 0) {
    return true;
  }

  return looksLikeBlockHeader(linePrefix) && looksLikeNestedBlockContent(firstLineContent);
}

function getCurrentLinePrefix(prefix: string): string {
  const lastNewline = prefix.lastIndexOf('\n');
  return lastNewline >= 0 ? prefix.slice(lastNewline + 1) : prefix;
}

function getNewLineBaseIndent(
  context: CompletionContext,
  firstLineIndent: string,
  firstLineContent: string,
  sharedIndent: string,
  originalLeadingWhitespace: string
): string {
  if (firstLineIndent.length > 0) {
    return context.indentation;
  }

  if (sharedIndent.length > 0 && originalLeadingWhitespace.startsWith('\n')) {
    return context.indentation;
  }

  if (looksLikeBlockHeader(getCurrentLinePrefix(context.prefix)) || looksLikeNestedBlockContent(firstLineContent)) {
    return `${context.indentation}${context.indentUnit}`;
  }

  return context.indentation;
}

function looksLikeBlockHeader(linePrefix: string): boolean {
  return /(?:[:{])\s*$/.test(linePrefix.trimEnd());
}

function looksLikeNestedBlockContent(content: string): boolean {
  return /^(return|yield|throw|raise|break|continue|pass|await|left\b|right\b|mid\b|pivot\b|else\b|elif\b|except\b|case\b|default\b|catch\b|for\b|while\b|if\b|with\b|try\b|finally\b|const\b|let\b|var\b)/.test(content.trim());
}

function trimDanglingTail(value: string): string {
  return value
    .replace(/[ \t]+$/gm, '')
    .replace(/\n{3,}/g, '\n\n')
    .replace(/[ \t]+$/g, '');
}

function trimToBalancedBoundary(value: string): string {
  let result = value.trimEnd();
  while (result.length > 0 && hasMoreClosersThanOpeners(result)) {
    result = result.slice(0, -1).trimEnd();
  }
  return result;
}

function hasMoreClosersThanOpeners(value: string): boolean {
  const pairs: Record<string, string> = {
    ')': '(',
    ']': '[',
    '}': '{'
  };

  const counts = new Map<string, number>([
    ['(', 0],
    ['[', 0],
    ['{', 0]
  ]);

  for (const char of value) {
    if (counts.has(char)) {
      counts.set(char, (counts.get(char) ?? 0) + 1);
      continue;
    }

    const opener = pairs[char];
    if (opener) {
      const next = (counts.get(opener) ?? 0) - 1;
      if (next < 0) {
        return true;
      }
      counts.set(opener, next);
    }
  }

  return false;
}
