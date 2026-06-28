import * as vscode from 'vscode';

export class StatusBarController implements vscode.Disposable {
  private readonly item: vscode.StatusBarItem;

  constructor() {
    this.item = vscode.window.createStatusBarItem(vscode.StatusBarAlignment.Right, 100);
    this.item.command = 'codeusVc.showLogs';
    this.item.tooltip = 'Show Codeus VC logs';
    this.item.show();
  }

  setReady(enabled: boolean): void {
    this.item.text = enabled ? '$(sparkle) Codeus VC' : '$(circle-slash) Codeus VC';
    this.item.tooltip = enabled ? 'Codeus VC ready. Click to show logs.' : 'Codeus VC disabled. Click to show logs.';
    this.item.backgroundColor = undefined;
  }

  setBusy(): void {
    this.item.text = '$(sync~spin) Codeus VC';
    this.item.tooltip = 'Codeus VC is requesting a completion. Click to show logs.';
    this.item.backgroundColor = undefined;
  }

  setWarning(message: string): void {
    this.item.text = '$(warning) Codeus VC';
    this.item.tooltip = `${message}\n\nClick to open Codeus VC logs.`;
    this.item.backgroundColor = new vscode.ThemeColor('statusBarItem.warningBackground');
  }

  dispose(): void {
    this.item.dispose();
  }
}
