import * as vscode from 'vscode';
import { Logger } from '../utils/logger';

export interface CompletionTelemetryRecord {
  id: string;
  documentUri: string;
  insertText: string;
  positionLine: number;
  positionCharacter: number;
  createdAt: number;
  triggerReason: string;
}

export class CompletionTelemetry {
  private readonly shown = new Map<string, CompletionTelemetryRecord>();
  private readonly recentlyAccepted = new Map<string, number>();

  constructor(private readonly logger: Logger) {}

  trackShown(record: CompletionTelemetryRecord): vscode.Command {
    this.shown.set(record.id, record);
    this.logger.info(
      `completion.shown id=${record.id} line=${record.positionLine + 1} char=${record.positionCharacter + 1} reason=${record.triggerReason} len=${record.insertText.length}`
    );

    return {
      command: 'codeusVc.acceptInlineCompletion',
      title: 'Track Codeus VC inline completion acceptance',
      arguments: [record.id]
    };
  }

  registerAccepted(recordId: string): void {
    const record = this.shown.get(recordId);
    if (!record) {
      this.logger.info(`completion.accepted id=${recordId} status=missing`);
      return;
    }

    const latencyMs = Date.now() - record.createdAt;
    const lineKey = buildLineKey(record.documentUri, record.positionLine);
    this.recentlyAccepted.set(lineKey, Date.now());
    this.shown.delete(recordId);
    this.logger.info(
      `completion.accepted id=${record.id} latencyMs=${latencyMs} chars=${record.insertText.length} lines=${countLines(record.insertText)} reason=${record.triggerReason}`
    );
  }

  registerMiss(document: vscode.TextDocument, position: vscode.Position): void {
    const lineKey = buildLineKey(document.uri.toString(), position.line);
    const acceptedAt = this.recentlyAccepted.get(lineKey);
    if (!acceptedAt) {
      return;
    }

    if (Date.now() - acceptedAt > 5_000) {
      this.recentlyAccepted.delete(lineKey);
      return;
    }

    this.logger.info(`completion.followup-edit line=${position.line + 1} char=${position.character + 1} windowMs=${Date.now() - acceptedAt}`);
    this.recentlyAccepted.delete(lineKey);
  }

  purgeDocument(document: vscode.TextDocument): void {
    const prefix = `${document.uri.toString()}#`;
    for (const key of this.recentlyAccepted.keys()) {
      if (key.startsWith(prefix)) {
        this.recentlyAccepted.delete(key);
      }
    }
  }
}

function buildLineKey(uri: string, line: number): string {
  return `${uri}#${line}`;
}

function countLines(value: string): number {
  return value.length === 0 ? 0 : value.split(/\r?\n/).length;
}
