import * as vscode from 'vscode';

export interface TriggerDecision {
  shouldTrigger: boolean;
  applyDebounce: boolean;
  reason: string;
}

const KEYWORD_TRIGGER = /\b(def|class|return|throw|raise|await|yield|new|case|extends|implements|import|from|const|let|var|type|function|if|elif|else|for|while|with|except|try)\s*[\w$]*$/;
const KEYWORD_SPACE_TRIGGER = /\b(def|class|return|throw|raise|await|yield|new|case|extends|implements|import|from|const|let|var|type|function|if|elif|else|for|while|with|except|try)\s+$/;
const COMMENT_TRIGGER = /(\/\/|#|--|;|\/\*)\s*[^\s]{3,}$/;
const CHAIN_TRIGGER = /(?:\.\s*|->\s*|::\s*)[\w$]*$/;
const BLOCK_TRIGGER = /[=>(,{\[:]\s*[\w$]*$/;
const SPACE_AFTER_PUNCTUATION_TRIGGER = /[=>(,{\[:]\s+$/;
const IDENTIFIER_TRIGGER = /[\w$]{2,}$/;

export function evaluateTrigger(
  document: vscode.TextDocument,
  position: vscode.Position,
  context: vscode.InlineCompletionContext
): TriggerDecision {
  if (context.triggerKind === vscode.InlineCompletionTriggerKind.Invoke) {
    return {
      shouldTrigger: true,
      applyDebounce: false,
      reason: 'explicit-invoke'
    };
  }

  if (context.selectedCompletionInfo) {
    return {
      shouldTrigger: true,
      applyDebounce: false,
      reason: 'completion-widget-visible'
    };
  }

  const line = document.lineAt(position.line).text;
  const linePrefix = line.slice(0, position.character);
  const lineSuffix = line.slice(position.character);
  const trimmedPrefix = linePrefix.trim();

  if (trimmedPrefix.length === 0) {
    return shouldTriggerOnIndentedLine(document, position)
      ? { shouldTrigger: true, applyDebounce: true, reason: 'indented-newline' }
      : { shouldTrigger: false, applyDebounce: true, reason: 'blank-prefix' };
  }

  if (isMidWord(document, position)) {
    return { shouldTrigger: false, applyDebounce: true, reason: 'mid-word' };
  }

  if (COMMENT_TRIGGER.test(linePrefix)) {
    return { shouldTrigger: true, applyDebounce: true, reason: 'comment-prefix' };
  }

  if (CHAIN_TRIGGER.test(linePrefix)) {
    return { shouldTrigger: true, applyDebounce: true, reason: 'chain-trigger' };
  }

  if (BLOCK_TRIGGER.test(linePrefix)) {
    return { shouldTrigger: true, applyDebounce: true, reason: 'block-trigger' };
  }

  if (KEYWORD_SPACE_TRIGGER.test(linePrefix)) {
    return { shouldTrigger: true, applyDebounce: true, reason: 'keyword-space-trigger' };
  }

  if (SPACE_AFTER_PUNCTUATION_TRIGGER.test(linePrefix)) {
    return { shouldTrigger: true, applyDebounce: true, reason: 'space-after-punctuation' };
  }

  if (KEYWORD_TRIGGER.test(linePrefix)) {
    return { shouldTrigger: true, applyDebounce: true, reason: 'keyword-trigger' };
  }

  if (IDENTIFIER_TRIGGER.test(linePrefix) && !startsWithHardBoundary(lineSuffix)) {
    return { shouldTrigger: true, applyDebounce: true, reason: 'identifier-tail' };
  }

  if (/[)\]}]$/.test(linePrefix)) {
    return { shouldTrigger: true, applyDebounce: true, reason: 'closing-delimiter' };
  }

  if (/\s+$/.test(linePrefix) && /[\w$)\]}]$/.test(linePrefix.trimEnd())) {
    return { shouldTrigger: true, applyDebounce: true, reason: 'post-token-whitespace' };
  }

  return { shouldTrigger: false, applyDebounce: true, reason: 'no-trigger-match' };
}

function shouldTriggerOnIndentedLine(document: vscode.TextDocument, position: vscode.Position): boolean {
  const currentLine = document.lineAt(position.line).text;
  if (!/^\s*$/.test(currentLine.slice(0, position.character))) {
    return false;
  }

  for (let line = position.line - 1; line >= 0 && line >= position.line - 3; line -= 1) {
    const previous = document.lineAt(line).text.trim();
    if (!previous) {
      continue;
    }

    return /[{:,=(\[]$/.test(previous) || /\b(def|class|return|case|else|try|finally|do|if|elif|for|while|with|except)\b[:\s{]*$/.test(previous);
  }

  return false;
}

function isMidWord(document: vscode.TextDocument, position: vscode.Position): boolean {
  const range = document.getWordRangeAtPosition(position);
  return !!range && position.character > range.start.character && position.character < range.end.character;
}

function startsWithHardBoundary(lineSuffix: string): boolean {
  return lineSuffix.length > 0 && /[\w$]/.test(lineSuffix[0]);
}
