import * as vscode from 'vscode';
import { CodeusSettings } from '../config/settings';

export interface CompletionContext {
  languageId: string;
  fileName: string;
  prefix: string;
  suffix: string;
  localWindow: string;
  cursorLine: number;
  cursorCharacter: number;
  indentation: string;
  indentUnit: string;
}

export class ContextEngine {
  build(document: vscode.TextDocument, position: vscode.Position, settings: CodeusSettings): CompletionContext {
    const fullText = document.getText();
    const offset = document.offsetAt(position);
    const prefix = fullText.slice(Math.max(0, offset - settings.prefixMaxChars), offset);
    const suffix = fullText.slice(offset, Math.min(fullText.length, offset + settings.suffixMaxChars));

    const startLine = Math.max(0, position.line - settings.contextWindowLines);
    const endLine = Math.min(document.lineCount - 1, position.line + settings.contextWindowLines);
    const localWindowRange = new vscode.Range(startLine, 0, endLine, document.lineAt(endLine).range.end.character);
    const localWindow = document.getText(localWindowRange);

    return {
      languageId: document.languageId,
      fileName: document.fileName,
      prefix,
      suffix,
      localWindow,
      cursorLine: position.line,
      cursorCharacter: position.character,
      indentation: getIndentation(document, position),
      indentUnit: getIndentUnit(document)
    };
  }
}

function getIndentation(document: vscode.TextDocument, position: vscode.Position): string {
  const lineText = document.lineAt(position.line).text;
  const match = lineText.match(/^\s*/);
  return match?.[0] ?? '';
}

function getIndentUnit(document: vscode.TextDocument): string {
  const editorConfig = vscode.workspace.getConfiguration('editor', document.uri);
  const insertSpaces = editorConfig.get<boolean>('insertSpaces', true);
  const tabSizeSetting = editorConfig.get<number | string>('tabSize', 2);
  const tabSize = typeof tabSizeSetting === 'number' && Number.isFinite(tabSizeSetting) ? Math.max(1, tabSizeSetting) : 2;
  return insertSpaces ? ' '.repeat(tabSize) : '\t';
}
