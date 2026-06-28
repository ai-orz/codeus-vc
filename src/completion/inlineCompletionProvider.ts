import * as vscode from 'vscode';
import { getSettings } from '../config/settings';
import { CompletionTelemetry } from '../telemetry/completionTelemetry';
import { Logger } from '../utils/logger';
import { CompletionOrchestrator } from './orchestrator';
import { evaluateTrigger } from './triggerRules';

export class CodeusInlineCompletionProvider implements vscode.InlineCompletionItemProvider {
  constructor(
    private readonly orchestrator: CompletionOrchestrator,
    private readonly telemetry: CompletionTelemetry,
    private readonly logger: Logger
  ) {}

  async provideInlineCompletionItems(
    document: vscode.TextDocument,
    position: vscode.Position,
    context: vscode.InlineCompletionContext,
    token: vscode.CancellationToken
  ): Promise<vscode.InlineCompletionItem[] | vscode.InlineCompletionList> {
    const trigger = evaluateTrigger(document, position, context);
    this.logger.debug('completion.trigger', {
      reason: trigger.reason,
      shouldTrigger: trigger.shouldTrigger,
      applyDebounce: trigger.applyDebounce,
      triggerKind: context.triggerKind,
      line: position.line + 1,
      character: position.character + 1,
      linePrefixPreview: document.lineAt(position.line).text.slice(Math.max(0, position.character - 80), position.character)
    });

    if (!trigger.shouldTrigger) {
      return [];
    }

    const settings = getSettings();
    if (trigger.applyDebounce && settings.debounceMs > 0) {
      const completed = await delay(settings.debounceMs, token);
      if (!completed) {
        this.logger.debug('completion.cancelled', {
          phase: 'debounce',
          line: position.line + 1,
          character: position.character + 1,
          reason: 'typing-continued-before-debounce-finished'
        });
        return [];
      }
    }

    if (token.isCancellationRequested) {
      this.logger.debug('completion.cancelled', {
        phase: 'before-orchestrator',
        line: position.line + 1,
        character: position.character + 1,
        reason: 'vscode-cancelled-request'
      });
      return [];
    }

    const completion = await this.orchestrator.provideCompletion(document, position, token);
    if (!completion) {
      return [];
    }

    const selectedInfo = context.selectedCompletionInfo;
    const range = selectedInfo?.range ?? new vscode.Range(position, position);
    const insertText = selectedInfo ? extendSelectedText(selectedInfo.text, completion.text) : completion.text;
    const filterText = selectedInfo ? insertText : undefined;

    const item = new vscode.InlineCompletionItem(insertText, range);
    item.filterText = filterText;
    item.command = this.telemetry.trackShown({
      id: createCompletionId(document, position),
      documentUri: document.uri.toString(),
      insertText,
      positionLine: position.line,
      positionCharacter: position.character,
      createdAt: Date.now(),
      triggerReason: trigger.reason
    });

    return [item];
  }
}

async function delay(ms: number, token: vscode.CancellationToken): Promise<boolean> {
  if (ms <= 0) {
    return true;
  }

  return new Promise<boolean>((resolve) => {
    const handle = setTimeout(() => resolve(true), ms);
    token.onCancellationRequested(() => {
      clearTimeout(handle);
      resolve(false);
    });
  });
}

function createCompletionId(document: vscode.TextDocument, position: vscode.Position): string {
  return `${document.uri.toString()}:${document.version}:${position.line}:${position.character}:${Date.now()}`;
}

function extendSelectedText(selectedText: string, generatedText: string): string {
  if (!selectedText) {
    return generatedText;
  }

  if (generatedText.startsWith(selectedText)) {
    return generatedText;
  }

  const trimmedGenerated = generatedText.trimStart();
  if (trimmedGenerated.startsWith(selectedText)) {
    return trimmedGenerated;
  }

  return `${selectedText}${generatedText}`;
}
