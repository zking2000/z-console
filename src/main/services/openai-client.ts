import type { ConnectionTestResult, ModelProfile, TokenUsage } from '@shared/types';
import { buildChatCompletionsUrl, buildModelsUrl } from '@shared/utils';

export type OpenAIContentPart =
  | { type: 'text'; text: string }
  | { type: 'image_url'; image_url: { url: string; detail?: 'auto' | 'high' | 'low' } };

export interface OpenAIToolCallPayload {
  id: string;
  type: 'function';
  function: {
    name: string;
    arguments: string;
  };
}

export interface OpenAIChatMessage {
  role: 'system' | 'user' | 'assistant' | 'tool';
  content: string | OpenAIContentPart[] | null;
  tool_calls?: OpenAIToolCallPayload[];
  tool_call_id?: string;
  name?: string;
}

export interface OpenAIToolDefinition {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: Record<string, unknown>;
  };
}

export interface StreamCompletionResult {
  content: string;
  reasoning: string;
  toolCalls: OpenAIToolCallPayload[];
  finishReason?: string;
  usage?: TokenUsage;
}

export interface StreamCallbacks {
  onTextDelta?: (delta: string) => void;
  onReasoningDelta?: (delta: string) => void;
}

/**
 * Stateful parser for SSE streams (supports arbitrary chunk splitting).
 */
export function createSseLineParser(onData: (payload: string) => void) {
  let buffer = '';

  return {
    push(chunk: string) {
      buffer += chunk.replace(/\r\n/g, '\n');
      let newlineIdx = buffer.indexOf('\n');
      while (newlineIdx !== -1) {
        const line = buffer.slice(0, newlineIdx).trim();
        buffer = buffer.slice(newlineIdx + 1);
        if (line.startsWith('data:')) {
          const data = line.slice(5).trim();
          if (data) onData(data);
        }
        newlineIdx = buffer.indexOf('\n');
      }
    },
    flush() {
      const trimmed = buffer.trim();
      if (trimmed.startsWith('data:')) {
        const data = trimmed.slice(5).trim();
        if (data) onData(data);
      }
      buffer = '';
    },
  };
}

function buildHeaders(profile: ModelProfile): Record<string, string> {
  const headers: Record<string, string> = {
    'Content-Type': 'application/json',
  };
  if (profile.apiKey.trim()) {
    headers.Authorization = `Bearer ${profile.apiKey.trim()}`;
  }
  if (profile.extraHeaders) {
    for (const [k, v] of Object.entries(profile.extraHeaders)) {
      if (k.trim() && v !== undefined) {
        headers[k.trim()] = v;
      }
    }
  }
  return headers;
}

export async function streamOpenAIChatCompletion(opts: {
  profile: ModelProfile;
  messages: OpenAIChatMessage[];
  tools?: OpenAIToolDefinition[];
  signal?: AbortSignal;
  callbacks?: StreamCallbacks;
  fetchImpl?: typeof fetch;
}): Promise<StreamCompletionResult> {
  const fetchFn = opts.fetchImpl ?? fetch;
  const url = buildChatCompletionsUrl(opts.profile.baseUrl);
  const headers = buildHeaders(opts.profile);

  const buildBody = (includeStreamOptions: boolean) => {
    const body: Record<string, unknown> = {
      model: opts.profile.model,
      messages: opts.messages,
      stream: true,
      temperature: opts.profile.temperature,
      max_tokens: opts.profile.maxTokens,
    };
    if (includeStreamOptions) {
      body.stream_options = { include_usage: true };
    }
    if (opts.tools && opts.tools.length > 0 && opts.profile.supportsTools) {
      body.tools = opts.tools;
      body.tool_choice = 'auto';
    }
    return body;
  };

  let response = await fetchFn(url, {
    method: 'POST',
    headers,
    body: JSON.stringify(buildBody(true)),
    signal: opts.signal,
  });

  // Fallback for OpenAI-compatible gateways that reject `stream_options`
  if (response.status === 400) {
    const errText = await response.text();
    if (/stream_options/i.test(errText)) {
      response = await fetchFn(url, {
        method: 'POST',
        headers,
        body: JSON.stringify(buildBody(false)),
        signal: opts.signal,
      });
    } else {
      throw new Error(`API HTTP 400: ${errText.slice(0, 600)}`);
    }
  }

  if (!response.ok) {
    const errText = await response.text().catch(() => '');
    throw new Error(
      `API HTTP ${response.status} ${response.statusText}: ${errText.slice(0, 600)}`,
    );
  }

  const contentType = response.headers.get('content-type') || '';

  // Handle non-streaming JSON response gracefully
  if (contentType.includes('application/json')) {
    const json = (await response.json()) as {
      choices?: Array<{
        message?: {
          content?: string;
          reasoning_content?: string;
          tool_calls?: OpenAIToolCallPayload[];
        };
        finish_reason?: string;
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
    };
    const choice = json.choices?.[0];
    const content = choice?.message?.content ?? '';
    const reasoning = choice?.message?.reasoning_content ?? '';
    if (reasoning) opts.callbacks?.onReasoningDelta?.(reasoning);
    if (content) opts.callbacks?.onTextDelta?.(content);
    return {
      content,
      reasoning,
      toolCalls: choice?.message?.tool_calls ?? [],
      finishReason: choice?.finish_reason,
      usage: json.usage
        ? {
            promptTokens: json.usage.prompt_tokens ?? 0,
            completionTokens: json.usage.completion_tokens ?? 0,
            totalTokens: json.usage.total_tokens ?? 0,
          }
        : undefined,
    };
  }

  // Streaming SSE parsing
  let content = '';
  let reasoning = '';
  let finishReason: string | undefined;
  let usage: TokenUsage | undefined;
  const toolMap = new Map<
    number,
    { id: string; name: string; arguments: string }
  >();

  // Track inline <think>...</think> blocks emitted inside content by some models
  let inThinkTag = false;
  let tagCarry = '';

  const emitContentChunk = (rawChunk: string) => {
    const combined = tagCarry + rawChunk;
    tagCarry = '';
    let cursor = 0;

    while (cursor < combined.length) {
      if (!inThinkTag) {
        const openIdx = combined.indexOf('<think>', cursor);
        if (openIdx === -1) {
          // Keep trailing partial '<think' prefix if at end
          const lastLt = combined.lastIndexOf('<');
          if (lastLt >= cursor && '<think>'.startsWith(combined.slice(lastLt))) {
            const safe = combined.slice(cursor, lastLt);
            if (safe) {
              content += safe;
              opts.callbacks?.onTextDelta?.(safe);
            }
            tagCarry = combined.slice(lastLt);
          } else {
            const rest = combined.slice(cursor);
            if (rest) {
              content += rest;
              opts.callbacks?.onTextDelta?.(rest);
            }
          }
          break;
        } else {
          const before = combined.slice(cursor, openIdx);
          if (before) {
            content += before;
            opts.callbacks?.onTextDelta?.(before);
          }
          inThinkTag = true;
          cursor = openIdx + '<think>'.length;
        }
      } else {
        const closeIdx = combined.indexOf('</think>', cursor);
        if (closeIdx === -1) {
          const lastLt = combined.lastIndexOf('<');
          if (lastLt >= cursor && '</think>'.startsWith(combined.slice(lastLt))) {
            const safe = combined.slice(cursor, lastLt);
            if (safe) {
              reasoning += safe;
              opts.callbacks?.onReasoningDelta?.(safe);
            }
            tagCarry = combined.slice(lastLt);
          } else {
            const rest = combined.slice(cursor);
            if (rest) {
              reasoning += rest;
              opts.callbacks?.onReasoningDelta?.(rest);
            }
          }
          break;
        } else {
          const inner = combined.slice(cursor, closeIdx);
          if (inner) {
            reasoning += inner;
            opts.callbacks?.onReasoningDelta?.(inner);
          }
          inThinkTag = false;
          cursor = closeIdx + '</think>'.length;
        }
      }
    }
  };

  const parser = createSseLineParser((data) => {
    if (data === '[DONE]') return;
    let parsed: {
      choices?: Array<{
        delta?: {
          content?: string | null;
          reasoning_content?: string | null;
          reasoning?: string | null;
          tool_calls?: Array<{
            index?: number;
            id?: string;
            function?: { name?: string; arguments?: string };
          }>;
        };
        finish_reason?: string | null;
      }>;
      usage?: {
        prompt_tokens?: number;
        completion_tokens?: number;
        total_tokens?: number;
      };
      error?: { message?: string };
    };

    try {
      parsed = JSON.parse(data);
    } catch {
      return;
    }

    if (parsed.error?.message) {
      throw new Error(`Stream API error: ${parsed.error.message}`);
    }

    if (parsed.usage) {
      usage = {
        promptTokens: parsed.usage.prompt_tokens ?? 0,
        completionTokens: parsed.usage.completion_tokens ?? 0,
        totalTokens: parsed.usage.total_tokens ?? 0,
      };
    }

    const choice = parsed.choices?.[0];
    if (!choice) return;
    if (choice.finish_reason) {
      finishReason = choice.finish_reason;
    }

    const delta = choice.delta;
    if (!delta) return;

    const reasoningDelta = delta.reasoning_content ?? delta.reasoning;
    if (reasoningDelta) {
      reasoning += reasoningDelta;
      opts.callbacks?.onReasoningDelta?.(reasoningDelta);
    }

    if (delta.content) {
      emitContentChunk(delta.content);
    }

    if (Array.isArray(delta.tool_calls)) {
      for (const tc of delta.tool_calls) {
        const index = tc.index ?? 0;
        const entry = toolMap.get(index) ?? {
          id: tc.id || `call_${index}_${Date.now()}`,
          name: '',
          arguments: '',
        };
        if (tc.id) entry.id = tc.id;
        if (tc.function?.name) entry.name += tc.function.name;
        if (tc.function?.arguments) entry.arguments += tc.function.arguments;
        toolMap.set(index, entry);
      }
    }
  });

  if (!response.body) {
    throw new Error('Empty response body from model endpoint');
  }

  const reader = response.body.getReader();
  const decoder = new TextDecoder('utf-8');

  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      parser.push(decoder.decode(value, { stream: true }));
    }
    parser.push(decoder.decode());
    parser.flush();
    if (tagCarry) {
      if (inThinkTag) {
        reasoning += tagCarry;
        opts.callbacks?.onReasoningDelta?.(tagCarry);
      } else {
        content += tagCarry;
        opts.callbacks?.onTextDelta?.(tagCarry);
      }
      tagCarry = '';
    }
  } finally {
    reader.releaseLock();
  }

  const toolCalls: OpenAIToolCallPayload[] = [...toolMap.entries()]
    .sort((a, b) => a[0] - b[0])
    .filter(([, tc]) => tc.name.trim().length > 0)
    .map(([, tc]) => ({
      id: tc.id,
      type: 'function',
      function: {
        name: tc.name,
        arguments: tc.arguments || '{}',
      },
    }));

  return {
    content,
    reasoning,
    toolCalls,
    finishReason,
    usage,
  };
}

export async function testOpenAIConnection(
  profile: ModelProfile,
  fetchImpl: typeof fetch = fetch,
): Promise<ConnectionTestResult> {
  const started = Date.now();
  const headers = buildHeaders(profile);
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), 12_000);

  try {
    const modelsUrl = buildModelsUrl(profile.baseUrl);
    const res = await fetchImpl(modelsUrl, {
      method: 'GET',
      headers,
      signal: controller.signal,
    });
    const latencyMs = Date.now() - started;

    if (res.ok) {
      const data = (await res.json().catch(() => ({}))) as {
        data?: Array<{ id?: string }>;
      };
      const availableModels = Array.isArray(data.data)
        ? data.data
            .map((m) => m.id)
            .filter((id): id is string => typeof id === 'string')
            .sort()
        : undefined;
      const modelMatched =
        availableModels && availableModels.length > 0
          ? availableModels.includes(profile.model)
          : true;
      return {
        ok: true,
        latencyMs,
        availableModels,
        message: modelMatched
          ? `连接成功（${latencyMs}ms），发现 ${availableModels?.length ?? 0} 个可用模型`
          : `端点连通（${latencyMs}ms），但模型 "${profile.model}" 不在 /models 返回列表中（部分中转仍可直接调用）`,
      };
    }

    // Some OpenAI-compatible proxies don't expose GET /models, test with minimal chat ping
    const chatUrl = buildChatCompletionsUrl(profile.baseUrl);
    const pingRes = await fetchImpl(chatUrl, {
      method: 'POST',
      headers,
      signal: controller.signal,
      body: JSON.stringify({
        model: profile.model,
        messages: [{ role: 'user', content: 'hi' }],
        max_tokens: 4,
        stream: false,
      }),
    });
    const pingLatency = Date.now() - started;
    if (pingRes.ok) {
      return {
        ok: true,
        latencyMs: pingLatency,
        message: `模型对话连通成功（${pingLatency}ms）`,
      };
    }
    const text = await pingRes.text().catch(() => '');
    return {
      ok: false,
      latencyMs: pingLatency,
      message: `连接失败 HTTP ${pingRes.status}: ${text.slice(0, 260)}`,
    };
  } catch (err) {
    const latencyMs = Date.now() - started;
    const msg = err instanceof Error ? err.message : String(err);
    return {
      ok: false,
      latencyMs,
      message: `请求异常: ${msg}`,
    };
  } finally {
    clearTimeout(timeout);
  }
}
