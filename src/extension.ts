import * as vscode from 'vscode';
import { registerCommands } from './commands/registerCommands';
import { CodeusInlineCompletionProvider } from './completion/inlineCompletionProvider';
import { CompletionOrchestrator } from './completion/orchestrator';
import { getSettings } from './config/settings';
import { ContextEngine } from './context/contextEngine';
import { OpenAiCompatibleProvider } from './llm/openAiCompatibleProvider';
import { PromptBuilder } from './prompt/promptBuilder';
import { SecretStore } from './security/secretStore';
import { StatusBarController } from './status/statusBar';
import { CompletionTelemetry } from './telemetry/completionTelemetry';
import { Logger } from './utils/logger';
import { PostProcessor } from './completion/postProcessor';

export function activate(context: vscode.ExtensionContext): void {
  const logger = new Logger('Codeus VC');
  const statusBar = new StatusBarController();
  const secretStore = new SecretStore(context.secrets);
  const telemetry = new CompletionTelemetry(logger);
  const orchestrator = new CompletionOrchestrator(
    new ContextEngine(),
    new PromptBuilder(),
    new OpenAiCompatibleProvider(logger),
    new PostProcessor(),
    secretStore,
    statusBar,
    logger
  );

  const inlineProvider = new CodeusInlineCompletionProvider(orchestrator, telemetry, logger);
  const selector: vscode.DocumentSelector = [{ scheme: 'file' }, { scheme: 'untitled' }];

  context.subscriptions.push(
    logger,
    statusBar,
    vscode.languages.registerInlineCompletionItemProvider(selector, inlineProvider)
  );

  registerCommands(context, secretStore, statusBar, telemetry, logger);

  const settings = getSettings();
  statusBar.setReady(settings.enabled);
  logger.info(`extension.activated enabled=${settings.enabled} model=${settings.model} baseUrl=${settings.apiBaseUrl}`);

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (event.affectsConfiguration('codeusVc')) {
        const nextSettings = getSettings();
        statusBar.setReady(nextSettings.enabled);
        logger.info(`configuration.changed enabled=${nextSettings.enabled} model=${nextSettings.model} baseUrl=${nextSettings.apiBaseUrl}`);
      }
    }),
    vscode.workspace.onDidChangeTextDocument((event) => {
      if (event.contentChanges.length > 0) {
        const lastChange = event.contentChanges[event.contentChanges.length - 1];
        telemetry.registerMiss(event.document, lastChange.range.end);
      }
    }),
    vscode.workspace.onDidCloseTextDocument((document) => {
      telemetry.purgeDocument(document);
    })
  );
}

export function deactivate(): void {
  // no-op
}
