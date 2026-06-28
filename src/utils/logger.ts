import * as vscode from 'vscode';

export class Logger {
  private readonly channel: vscode.OutputChannel;

  constructor(name: string) {
    this.channel = vscode.window.createOutputChannel(name);
  }

  info(message: string): void {
    this.channel.appendLine(`[info] ${message}`);
  }

  warn(message: string): void {
    this.channel.appendLine(`[warn] ${message}`);
  }

  error(message: string): void {
    this.channel.appendLine(`[error] ${message}`);
  }

  debug(scope: string, data: Record<string, unknown>): void {
    this.channel.appendLine(`[debug] ${scope} ${JSON.stringify(sanitize(data))}`);
  }

  show(): void {
    this.channel.show(true);
  }

  dispose(): void {
    this.channel.dispose();
  }
}

function sanitize(value: unknown): unknown {
  if (typeof value === 'string') {
    return truncate(value);
  }

  if (Array.isArray(value)) {
    return value.map((item) => sanitize(item));
  }

  if (!value || typeof value !== 'object') {
    return value;
  }

  const record = value as Record<string, unknown>;
  const result: Record<string, unknown> = {};

  for (const [key, entry] of Object.entries(record)) {
    if (/api[-_]?key|authorization|token|secret/i.test(key)) {
      result[key] = '<redacted>';
      continue;
    }

    result[key] = sanitize(entry);
  }

  return result;
}

function truncate(value: string, maxLength = 400): string {
  return value.length > maxLength ? `${value.slice(0, maxLength)}…` : value;
}
