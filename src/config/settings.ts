import * as vscode from 'vscode';

export const EXTENSION_NAMESPACE = 'codeusVc';
export const API_KEY_SECRET_KEY = 'codeusVc.apiKey';

export interface CodeusSettings {
  enabled: boolean;
  apiBaseUrl: string;
  model: string;
  temperature: number;
  maxOutputTokens: number;
  debounceMs: number;
  prefixMaxChars: number;
  suffixMaxChars: number;
  contextWindowLines: number;
  allowedLanguages: string[];
  multilineCompletions: boolean;
  requestTimeoutMs: number;
  extraRequestBody: Record<string, unknown>;
}

export function getSettings(): CodeusSettings {
  const config = vscode.workspace.getConfiguration(EXTENSION_NAMESPACE);

  return {
    enabled: config.get<boolean>('enabled', true),
    apiBaseUrl: normalizeBaseUrl(config.get<string>('apiBaseUrl', 'https://api.openai.com/v1')),
    model: config.get<string>('model', 'gpt-4.1-mini'),
    temperature: config.get<number>('temperature', 0.2),
    maxOutputTokens: config.get<number>('maxOutputTokens', 128),
    debounceMs: config.get<number>('debounceMs', 180),
    prefixMaxChars: config.get<number>('prefixMaxChars', 4000),
    suffixMaxChars: config.get<number>('suffixMaxChars', 1200),
    contextWindowLines: config.get<number>('contextWindowLines', 40),
    allowedLanguages: config.get<string[]>('allowedLanguages', []),
    multilineCompletions: config.get<boolean>('multilineCompletions', true),
    requestTimeoutMs: config.get<number>('requestTimeoutMs', 12000),
    extraRequestBody: normalizeExtraRequestBody(config.get<Record<string, unknown>>('extraRequestBody', {}))
  };
}

export function isLanguageAllowed(languageId: string, settings = getSettings()): boolean {
  return settings.allowedLanguages.length === 0 || settings.allowedLanguages.includes(languageId);
}

function normalizeBaseUrl(value: string): string {
  return value.replace(/\/+$/, '');
}

function normalizeExtraRequestBody(value: Record<string, unknown> | undefined): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value) ? value : {};
}
