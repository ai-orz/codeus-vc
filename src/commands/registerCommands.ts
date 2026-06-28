import * as vscode from 'vscode';
import { EXTENSION_NAMESPACE } from '../config/settings';
import { SecretStore } from '../security/secretStore';
import { StatusBarController } from '../status/statusBar';
import { CompletionTelemetry } from '../telemetry/completionTelemetry';
import { Logger } from '../utils/logger';

export function registerCommands(
  context: vscode.ExtensionContext,
  secretStore: SecretStore,
  statusBar: StatusBarController,
  telemetry: CompletionTelemetry,
  logger: Logger
): void {
  context.subscriptions.push(
    vscode.commands.registerCommand('codeusVc.setApiKey', async () => {
      const value = await vscode.window.showInputBox({
        title: 'Codeus VC API Key',
        prompt: 'Enter your OpenAI-compatible API key',
        password: true,
        ignoreFocusOut: true,
        validateInput(input) {
          return input.trim().length > 0 ? undefined : 'API key is required';
        }
      });

      if (!value) {
        return;
      }

      await secretStore.setApiKey(value);
      statusBar.setReady(true);
      vscode.window.showInformationMessage('Codeus VC API key saved securely.');
    }),
    vscode.commands.registerCommand('codeusVc.clearApiKey', async () => {
      await secretStore.clearApiKey();
      statusBar.setWarning('API key cleared. Click to open logs, then run "Codeus VC: Set API Key".');
      vscode.window.showInformationMessage('Codeus VC API key cleared.');
    }),
    vscode.commands.registerCommand('codeusVc.toggleInlineCompletions', async () => {
      const config = vscode.workspace.getConfiguration(EXTENSION_NAMESPACE);
      const current = config.get<boolean>('enabled', true);
      await config.update('enabled', !current, vscode.ConfigurationTarget.Global);
      statusBar.setReady(!current);
      vscode.window.showInformationMessage(`Codeus VC inline completions ${!current ? 'enabled' : 'disabled'}.`);
    }),
    vscode.commands.registerCommand('codeusVc.triggerInlineCompletion', async () => {
      logger.debug('command.triggerInlineCompletion', { source: 'manual-command' });
      await vscode.commands.executeCommand('editor.action.inlineSuggest.trigger');
    }),
    vscode.commands.registerCommand('codeusVc.acceptInlineCompletion', async (recordId: string) => {
      telemetry.registerAccepted(recordId);
    }),
    vscode.commands.registerCommand('codeusVc.showLogs', async () => {
      logger.show();
    })
  );
}
