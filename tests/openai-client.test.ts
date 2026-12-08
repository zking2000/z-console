import { describe, expect, it } from 'vitest';
import {
  createSseLineParser,
  streamOpenAIChatCompletion,
  testOpenAIConnection,
} from '../src/main/services/openai-client';
import type { ModelProfile } from '../src/shared/types';

const TEST_PROFILE: ModelProfile = {
  id: 'test',
  name: 'Test',
  baseUrl: 'https://example.invalid/v1',
  apiKey: 'sk-test',
  model: 'gpt-4o',
  supportsVision: true,
  supportsTools: true,
  temperature: 0.2,
  maxTokens: 1024,
};

function makeSseResponse(chunks: string[], status = 200): Response {
  const encoder = new TextEncoder();
  const stream = new ReadableStream<Uint8Array>({
    start(controller) {
      for (const c of chunks) {
        controller.enqueue(encoder.encode(c));
      }
      controller.close();
    },
  });
  return new Response(stream, {
    status,
    headers: { 'content-type': 'text/event-stream' },
  });
}

describe('openai-client', () => {
  it('parses chunked SSE frames accurately across boundaries', () => {
    const received: string[] = [];
    const parser = createSseLineParser((d) => received.push(d));
    parser.push('data: {"a":');
    parser.push('1}\n\ndata: [DO');
    parser.push('NE]\n');
    parser.flush();
    expect(received).toEqual(['{"a":1}', '[DONE]']);
  });

  it('streams content, inline <think> reasoning, tool_calls deltas, and usage', async () => {
    const textDeltas: string[] = [];
    const reasoningDeltas: string[] = [];

    const sseChunks = [
      'data: {"choices":[{"delta":{"content":"<thi"}}]}\n\n',
      'data: {"choices":[{"delta":{"content":"nk>inspecting screenshot</think>Found bug."}}]}\n\n',
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"id":"call_1","function":{"name":"read_","arguments":"{\\"path\\":"}}]}}]}\n\n',
      'data: {"choices":[{"delta":{"tool_calls":[{"index":0,"function":{"name":"file","arguments":"\\"a.ts\\"}"}}]}}]}\n\n',
      'data: {"usage":{"prompt_tokens":120,"completion_tokens":35,"total_tokens":155},"choices":[]}\n\n',
      'data: [DONE]\n\n',
    ];

    const fakeFetch: typeof fetch = async () => makeSseResponse(sseChunks);

    const res = await streamOpenAIChatCompletion({
      profile: TEST_PROFILE,
      messages: [{ role: 'user', content: 'analyze' }],
      fetchImpl: fakeFetch,
      callbacks: {
        onTextDelta: (d) => textDeltas.push(d),
        onReasoningDelta: (d) => reasoningDeltas.push(d),
      },
    });

    expect(res.reasoning).toBe('inspecting screenshot');
    expect(res.content).toBe('Found bug.');
    expect(reasoningDeltas.join('')).toBe('inspecting screenshot');
    expect(textDeltas.join('')).toBe('Found bug.');
    expect(res.toolCalls).toEqual([
      {
        id: 'call_1',
        type: 'function',
        function: { name: 'read_file', arguments: '{"path":"a.ts"}' },
      },
    ]);
    expect(res.usage?.totalTokens).toBe(155);
  });

  it('tests /models connectivity and returns model list', async () => {
    const fakeFetch: typeof fetch = async () =>
      new Response(
        JSON.stringify({ data: [{ id: 'gpt-4o' }, { id: 'o3-mini' }] }),
        { status: 200, headers: { 'content-type': 'application/json' } },
      );

    const result = await testOpenAIConnection(TEST_PROFILE, fakeFetch);
    expect(result.ok).toBe(true);
    expect(result.availableModels).toEqual(['gpt-4o', 'o3-mini']);
  });
});
