import { CodeusSettings } from '../config/settings';
import { Logger } from '../utils/logger';
import { PromptPayload } from '../prompt/promptBuilder';

export interface CompletionRequest {
  prompt: PromptPayload;
  signal: AbortSignal;
  settings: CodeusSettings;
  apiKey: string;
}

export class OpenAiCompatibleProvider {
  constructor(private readonly logger: Logger) {}

  async complete(request: CompletionRequest): Promise<string> {
    const { prompt, signal, settings, apiKey } = request;
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort('Request timed out'), settings.requestTimeoutMs);

    const compositeSignal = anySignal([signal, controller.signal]);
    const requestBody = {
      model: settings.model,
      temperature: settings.temperature,
      max_tokens: settings.maxOutputTokens,
      messages: [
        { role: 'system', content: prompt.systemPrompt },
        { role: 'user', content: prompt.userPrompt }
      ],
      ...settings.extraRequestBody
    };

    this.logger.debug('llm.request', {
      endpoint: `${settings.apiBaseUrl}/chat/completions`,
      model: settings.model,
      temperature: settings.temperature,
      max_tokens: settings.maxOutputTokens,
      extraRequestBody: settings.extraRequestBody,
      promptPreview: prompt.userPrompt,
      apiKeyPresent: Boolean(apiKey)
    });

    try {
      const response = await fetch(`${settings.apiBaseUrl}/chat/completions`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${apiKey}`
        },
        body: JSON.stringify(requestBody),
        signal: compositeSignal
      });

      this.logger.debug('llm.response.meta', {
        status: response.status,
        statusText: response.statusText,
        ok: response.ok,
        contentType: response.headers.get('content-type')
      });

      if (!response.ok) {
        const errorText = await safeReadError(response);
        this.logger.warn(`llm.response.errorBody ${errorText}`);
        throw new Error(`LLM request failed (${response.status}): ${errorText}`);
      }

      const data = (await response.json()) as OpenAiCompatibleResponse;
      this.logger.debug('llm.response.body', {
        topLevelKeys: Object.keys(data as Record<string, unknown>),
        firstChoiceKeys: Object.keys((data.choices?.[0] as Record<string, unknown> | undefined) ?? {}),
        firstChoiceFinishReason: data.choices?.[0]?.finish_reason,
        firstChoiceMessageKeys: Object.keys((data.choices?.[0]?.message as Record<string, unknown> | undefined) ?? {}),
        firstChoiceMessageContentSummary: summarizeContent(data.choices?.[0]?.message?.content),
        outputTextLength: typeof data.output_text === 'string' ? data.output_text.length : 0
      });

      const content = extractCompletionText(data);
      if (!content) {
        throw buildMissingContentError(data);
      }

      this.logger.debug('llm.response.extracted', {
        completionLength: content.length,
        preview: content
      });

      return content;
    } finally {
      clearTimeout(timeout);
    }
  }
}

interface OpenAiCompatibleResponse {
  output_text?: string;
  choices?: Array<{
    finish_reason?: string | null;
    text?: string;
    delta?: {
      content?: ContentValue;
    };
    message?: {
      content?: ContentValue;
      reasoning_content?: string;
      refusal?: string | null;
      tool_calls?: unknown[];
    };
  }>;
}

type ContentValue = string | Array<string | ContentPart> | ContentPart | null | undefined;

interface ContentPart {
  text?: string;
  type?: string;
}

async function safeReadError(response: Response): Promise<string> {
  try {
    const body = await response.text();
    return body.slice(0, 500);
  } catch {
    return response.statusText;
  }
}

function anySignal(signals: AbortSignal[]): AbortSignal {
  const controller = new AbortController();

  for (const signal of signals) {
    if (signal.aborted) {
      controller.abort(signal.reason);
      return controller.signal;
    }

    signal.addEventListener(
      'abort',
      () => {
        if (!controller.signal.aborted) {
          controller.abort(signal.reason);
        }
      },
      { once: true }
    );
  }

  return controller.signal;
}

function extractCompletionText(data: OpenAiCompatibleResponse): string | undefined {
  if (typeof data.output_text === 'string' && data.output_text.trim().length > 0) {
    return data.output_text;
  }

  const choice = data.choices?.[0];
  if (!choice) {
    return undefined;
  }

  if (typeof choice.text === 'string' && choice.text.trim().length > 0) {
    return choice.text;
  }

  const messageContent = extractContent(choice.message?.content);
  if (messageContent) {
    return messageContent;
  }

  const deltaContent = extractContent(choice.delta?.content);
  if (deltaContent) {
    return deltaContent;
  }

  return undefined;
}

function extractContent(content: ContentValue): string | undefined {
  if (typeof content === 'string' && content.trim().length > 0) {
    return content;
  }

  if (!content) {
    return undefined;
  }

  if (Array.isArray(content)) {
    const text = content
      .map((part) => {
        if (typeof part === 'string') {
          return part;
        }
        return typeof part?.text === 'string' ? part.text : '';
      })
      .join('')
      .trim();

    return text.length > 0 ? text : undefined;
  }

  if (typeof content !== 'string' && typeof content.text === 'string' && content.text.trim().length > 0) {
    return content.text;
  }

  return undefined;
}

function buildMissingContentError(data: OpenAiCompatibleResponse): Error {
  const message = data.choices?.[0]?.message;
  const finishReason = data.choices?.[0]?.finish_reason ?? 'unknown';
  const hasReasoning = typeof message?.reasoning_content === 'string' && message.reasoning_content.trim().length > 0;
  const contentSummary = summarizeContent(message?.content);

  if (hasReasoning && (contentSummary === 'string(len=0)' || contentSummary === 'null') && finishReason === 'length') {
    return new Error(
      `Model returned reasoning_content but no final content before hitting the token limit. Increase codeusVc.maxOutputTokens or set codeusVc.extraRequestBody to disable thinking/reasoning for this provider. ${describeUnexpectedResponse(data)}`
    );
  }

  if (hasReasoning && (contentSummary === 'string(len=0)' || contentSummary === 'null')) {
    return new Error(
      `Model returned reasoning_content but no final content. Try setting codeusVc.extraRequestBody to disable thinking/reasoning for this provider. ${describeUnexpectedResponse(data)}`
    );
  }

  return new Error(`LLM response did not contain completion text. ${describeUnexpectedResponse(data)}`);
}

function describeUnexpectedResponse(data: OpenAiCompatibleResponse): string {
  const topLevelKeys = Object.keys(data as Record<string, unknown>).slice(0, 10).join(', ') || 'none';
  const firstChoice = data.choices?.[0] as Record<string, unknown> | undefined;
  const choiceKeys = firstChoice ? Object.keys(firstChoice).slice(0, 10).join(', ') : 'none';
  const finishReason = data.choices?.[0]?.finish_reason ?? 'unknown';
  const message = data.choices?.[0]?.message;
  const messageKeys = message ? Object.keys(message as Record<string, unknown>).slice(0, 10).join(', ') : 'none';
  const contentSummary = summarizeContent(message?.content);
  const refusal = typeof message?.refusal === 'string' && message.refusal.trim().length > 0 ? ` refusal=${truncate(message.refusal)}` : '';
  const reasoning = typeof message?.reasoning_content === 'string' && message.reasoning_content.trim().length > 0
    ? ` reasoning_content=${truncate(message.reasoning_content)}`
    : '';
  const toolCalls = Array.isArray(message?.tool_calls) ? ` tool_calls=${message.tool_calls.length}` : '';

  return `Top-level keys: [${topLevelKeys}]. First choice keys: [${choiceKeys}]. finish_reason=${finishReason}. message keys: [${messageKeys}]. content=${contentSummary}.${refusal}${reasoning}${toolCalls}`;
}

function summarizeContent(content: ContentValue): string {
  if (typeof content === 'string') {
    return `string(len=${content.length})`;
  }

  if (content === null || content === undefined) {
    return 'null';
  }

  if (Array.isArray(content)) {
    const types = content
      .map((part) => {
        if (typeof part === 'string') {
          return 'string';
        }
        return part?.type ?? 'unknown';
      })
      .slice(0, 5)
      .join(', ');
    return `array(len=${content.length}, types=[${types}])`;
  }

  return `object(keys=[${Object.keys(content).slice(0, 10).join(', ')}])`;
}

function truncate(value: string, maxLength = 160): string {
  return value.length > maxLength ? `${value.slice(0, maxLength)}…` : value;
}
