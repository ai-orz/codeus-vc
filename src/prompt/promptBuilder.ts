import { CompletionContext } from '../context/contextEngine';
import { CodeusSettings } from '../config/settings';

export interface PromptPayload {
  systemPrompt: string;
  userPrompt: string;
}

export class PromptBuilder {
  build(context: CompletionContext, settings: CodeusSettings): PromptPayload {
    const systemPrompt = [
      'You are an expert code completion engine.',
      'Return only the code that should be inserted at the cursor.',
      'Do not include markdown fences, explanations, comments about the answer, or backticks.',
      'Do not repeat the existing prefix unless necessary for valid continuation.',
      settings.multilineCompletions
        ? 'You may return multiple lines, but stop at a natural completion boundary.'
        : 'Return a single-line completion only.',
      'Preserve the relative indentation structure of multiline code.',
      'Do not flatten nested blocks.',
      'The returned code must be directly insertable at the cursor with correct indentation.'
    ].join(' ');

    const userPrompt = [
      `Language: ${context.languageId}`,
      `File: ${context.fileName}`,
      `Cursor: line ${context.cursorLine + 1}, character ${context.cursorCharacter + 1}`,
      `Current indentation: ${JSON.stringify(context.indentation)}`,
      `Indent unit: ${JSON.stringify(context.indentUnit)}`,
      '',
      'Nearby code:',
      '<local_context>',
      context.localWindow,
      '</local_context>',
      '',
      'Code before cursor:',
      '<prefix>',
      context.prefix,
      '</prefix>',
      '',
      'Code after cursor:',
      '<suffix>',
      context.suffix,
      '</suffix>',
      '',
      'Return only the completion text to insert at the cursor.',
      'For multiline output, preserve nested indentation relative to the first generated line.'
    ].join('\n');

    return { systemPrompt, userPrompt };
  }
}
