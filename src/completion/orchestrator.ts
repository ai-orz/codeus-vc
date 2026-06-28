import * as vscode from 'vscode';
import { MemoryCache } from '../cache/memoryCache';
import { getSettings, isLanguageAllowed } from '../config/settings';
import { ContextEngine, CompletionContext } from '../context/contextEngine';
import { OpenAiCompatibleProvider } from '../llm/openAiCompatibleProvider';
import { PromptBuilder } from '../prompt/promptBuilder';
import { SecretStore } from '../security/secretStore';
import { StatusBarController } from '../status/statusBar';
import { Logger } from '../utils/logger';
import { PostProcessor } from './postProcessor';

const CACHE_TTL_MS = 10_000;

export interface CompletionResult {
  text: string;
  context: CompletionContext;
}

export class CompletionOrchestrator {
  private readonly cache = new MemoryCache<string>();
  private readonly inFlight = new Map<string, Promise<CompletionResult | undefined>>();

  constructor(
    private readonly contextEngine: ContextEngine,
    private readonly promptBuilder: PromptBuilder,
    private readonly provider: OpenAiCompatibleProvider,
    private readonly postProcessor: PostProcessor,
    private readonly secretStore: SecretStore,
    private readonly statusBar: StatusBarController,
    private readonly logger: Logger
  ) {}

  async provideCompletion(document: vscode.TextDocument, position: vscode.Position, token: vscode.CancellationToken): Promise<CompletionResult | undefined> {
    const settings = getSettings();
    if (!settings.enabled || !isLanguageAllowed(document.languageId, settings)) {
      this.logger.debug('completion.skip', {
        reason: 'disabled-or-language-filtered',
        enabled: settings.enabled,
        languageId: document.languageId,
        allowedLanguages: settings.allowedLanguages
      });
      this.statusBar.setReady(settings.enabled);
      return undefined;
    }

    const apiKey = await this.secretStore.getApiKey();
    if (!apiKey) {
      this.logger.warn('completion.skip missing API key');
      this.statusBar.setWarning('API key missing. Click to open logs, then run "Codeus VC: Set API Key".');
      return undefined;
    }

    const completionContext = this.contextEngine.build(document, position, settings);
    const requestKey = buildRequestKey(completionContext, settings.model);
    this.logger.debug('completion.start', {
      fileName: document.fileName,
      languageId: document.languageId,
      line: position.line + 1,
      character: position.character + 1,
      model: settings.model,
      requestKeyPreview: requestKey.slice(0, 160),
      prefixLength: completionContext.prefix.length,
      suffixLength: completionContext.suffix.length,
      contextWindowLength: completionContext.localWindow.length
    });

    const cached = this.cache.get(requestKey);
    if (cached !== undefined) {
      this.logger.debug('completion.cacheHit', {
        requestKeyPreview: requestKey.slice(0, 160),
        completionLength: cached.length
      });
      this.statusBar.setReady(true);
      return { text: cached, context: completionContext };
    }

    const existing = this.inFlight.get(requestKey);
    if (existing) {
      this.logger.debug('completion.reuseInflight', {
        requestKeyPreview: requestKey.slice(0, 160)
      });
      return existing;
    }

    const prompt = this.promptBuilder.build(completionContext, settings);
    const abortController = new AbortController();
    token.onCancellationRequested(() => abortController.abort('VS Code request cancelled'));

    const requestPromise = (async () => {
      try {
        this.statusBar.setBusy();
        const raw = await this.provider.complete({
          prompt,
          signal: abortController.signal,
          settings,
          apiKey
        });

        this.logger.debug('completion.raw', {
          completionLength: raw.length,
          preview: raw
        });

        const cleaned = this.postProcessor.clean(raw, completionContext, settings);
        this.logger.debug('completion.cleaned', {
          completionLength: cleaned.length,
          preview: cleaned
        });

        if (!cleaned.trim()) {
          this.logger.warn('completion.emptyAfterPostProcess');
          this.statusBar.setWarning('Completion became empty after post-processing. Click to open logs.');
          return undefined;
        }

        this.cache.set(requestKey, cleaned, CACHE_TTL_MS);
        this.statusBar.setReady(true);
        return { text: cleaned, context: completionContext };
      } catch (error) {
        if (!isAbortError(error)) {
          const message = error instanceof Error ? error.message : String(error);
          this.logger.error(`completion.failed ${message}`);
          this.statusBar.setWarning(`${message}\n\nClick to open Codeus VC logs.`);
          this.logger.show();
        } else {
          this.logger.debug('completion.cancelled', {
            reason: error instanceof Error ? error.message : String(error)
          });
        }
        return undefined;
      } finally {
        this.inFlight.delete(requestKey);
      }
    })();

    this.inFlight.set(requestKey, requestPromise);
    return requestPromise;
  }
}

function buildRequestKey(context: CompletionContext, model: string): string {
  return JSON.stringify({
    model,
    languageId: context.languageId,
    prefix: context.prefix.slice(-600),
    suffix: context.suffix.slice(0, 200)
  });
}

function isAbortError(error: unknown): boolean {
  if (error instanceof Error) {
    return error.name === 'AbortError' || error.message.includes('aborted') || error.message.includes('cancelled');
  }

  return false;
}
