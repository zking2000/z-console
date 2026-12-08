import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import type {
  AgentEvent,
  ApprovalDecision,
  ChatMessage,
  Conversation,
  LocalSkill,
  ModelProfile,
  PermissionMode,
  SendMessagePayload,
  ToolCallRecord,
} from '@shared/types';
import { safeJsonParse } from '@shared/utils';
import {
  streamOpenAIChatCompletion,
  type OpenAIChatMessage,
  type OpenAIContentPart,
  type OpenAIToolCallPayload,
  type OpenAIToolDefinition,
} from './openai-client';
import type { SkillsService } from './skills';
import type { StorageService } from './storage';
import {
  editFileWithDiff,
  grepSearch,
  listWorkspaceTree,
  previewEditFileDiff,
  previewWriteFileDiff,
  readFileWithLines,
  runShellCommand,
  searchWorkspaceFiles,
  writeFileWithDiff,
} from './workspace';

const MUTATING_TOOLS = new Set(['write_file', 'edit_file', 'run_command']);

export const AGENT_TOOL_DEFINITIONS: OpenAIToolDefinition[] = [
  {
    type: 'function',
    function: {
      name: 'read_file',
      description:
        'Read a file inside the current workspace with line numbers. Use start_line and end_line for large files.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Relative or absolute path within the workspace.',
          },
          start_line: {
            type: 'integer',
            description: '1-based start line number (optional).',
          },
          end_line: {
            type: 'integer',
            description: '1-based inclusive end line number (optional).',
          },
        },
        required: ['path'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'write_file',
      description:
        'Create a new file or completely overwrite an existing file in the workspace.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Relative or absolute path within the workspace.',
          },
          content: {
            type: 'string',
            description: 'Full content to write to the file.',
          },
        },
        required: ['path', 'content'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'edit_file',
      description:
        'Replace an exact text snippet inside an existing workspace file. Include enough surrounding context so target matches uniquely.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Relative or absolute path within the workspace.',
          },
          target: {
            type: 'string',
            description: 'Exact existing text to replace.',
          },
          replacement: {
            type: 'string',
            description: 'New replacement text.',
          },
          replace_all: {
            type: 'boolean',
            description: 'Replace every occurrence if true (default false).',
          },
        },
        required: ['path', 'target', 'replacement'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'list_directory',
      description: 'List files and subdirectories in a workspace directory.',
      parameters: {
        type: 'object',
        properties: {
          path: {
            type: 'string',
            description: 'Relative directory path (default ".").',
          },
          depth: {
            type: 'integer',
            description: 'Directory recursion depth 1-4 (default 2).',
          },
        },
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'find_files',
      description: 'Find workspace files by fuzzy filename or path query.',
      parameters: {
        type: 'object',
        properties: {
          query: {
            type: 'string',
            description: 'Filename or path substring to match.',
          },
        },
        required: ['query'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'grep_search',
      description:
        'Search file contents across the workspace using a regex or text query.',
      parameters: {
        type: 'object',
        properties: {
          pattern: {
            type: 'string',
            description: 'Text or regular expression pattern to search.',
          },
          path: {
            type: 'string',
            description: 'Optional relative file or directory to scope the search.',
          },
        },
        required: ['pattern'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_command',
      description:
        'Execute a shell command inside the workspace directory (macOS zsh). Use for running tests, builds, linters, git status, etc.',
      parameters: {
        type: 'object',
        properties: {
          command: {
            type: 'string',
            description: 'Shell command string to execute.',
          },
          timeout_seconds: {
            type: 'integer',
            description: 'Optional timeout in seconds (default 60, max 300).',
          },
        },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'read_skill',
      description:
        'Load the full SKILL.md instructions for one of the available local skills.',
      parameters: {
        type: 'object',
        properties: {
          name: {
            type: 'string',
            description: 'Exact name of the local skill to read.',
          },
        },
        required: ['name'],
      },
    },
  },
];

interface ActiveRun {
  controller: AbortController;
  sessionAutoApproved: boolean;
  pendingApprovals: Map<
    string,
    {
      resolve: (decision: ApprovalDecision['decision']) => void;
    }
  >;
}

export class AgentService {
  private readonly storage: StorageService;
  private readonly skills: SkillsService;
  private readonly emit: (event: AgentEvent) => void;
  private readonly activeRuns = new Map<string, ActiveRun>();

  constructor(opts: {
    storage: StorageService;
    skills: SkillsService;
    emit: (event: AgentEvent) => void;
  }) {
    this.storage = opts.storage;
    this.skills = opts.skills;
    this.emit = opts.emit;
  }

  abort(conversationId: string): void {
    const run = this.activeRuns.get(conversationId);
    if (!run) return;
    run.controller.abort();
    for (const pending of run.pendingApprovals.values()) {
      pending.resolve('deny');
    }
    run.pendingApprovals.clear();
  }

  respondApproval(decision: ApprovalDecision): void {
    const run = this.activeRuns.get(decision.conversationId);
    if (!run) return;
    const pending = run.pendingApprovals.get(decision.toolCallId);
    if (!pending) return;
    run.pendingApprovals.delete(decision.toolCallId);
    if (decision.decision === 'approve_session') {
      run.sessionAutoApproved = true;
    }
    pending.resolve(decision.decision);
  }

  private buildSystemPrompt(opts: {
    profile: ModelProfile;
    workspacePath: string;
    permissionMode: PermissionMode;
    allSkills: LocalSkill[];
    activeSkillIds: string[];
  }): string {
    const activeSet = new Set(opts.activeSkillIds);
    const activeSkills = opts.allSkills.filter((s) => activeSet.has(s.id));
    const otherSkills = opts.allSkills.filter((s) => !activeSet.has(s.id));

    const parts: string[] = [
      'You are z-console, an expert macOS AI coding console assistant.',
      'Be concise, direct, and accurate. When the user pastes error screenshots or stack traces, carefully read all visible text, file paths, line numbers, and error codes from the image before diagnosing root causes and proposing or applying fixes.',
      `Active workspace directory: ${opts.workspacePath}`,
      `Execution mode: ${opts.permissionMode === 'chat' ? 'Chat Only (no file/shell tools enabled)' : opts.permissionMode === 'auto' ? 'Auto Agent (workspace tools enabled)' : 'Interactive Agent (read tools run automatically; file edits and shell commands require user approval)'}.`,
    ];

    if (opts.profile.systemPrompt?.trim()) {
      parts.push('', '## Custom Model System Instructions', opts.profile.systemPrompt.trim());
    }

    if (activeSkills.length > 0) {
      parts.push('', '## Active Local Skills (Follow these instructions closely)');
      for (const skill of activeSkills) {
        parts.push(
          `\n### Skill: ${skill.name}\nSource: ${skill.filePath}\n\n${skill.body}`,
        );
      }
    }

    if (otherSkills.length > 0 && opts.permissionMode !== 'chat') {
      parts.push(
        '',
        '## Available Local Skills (call `read_skill` when relevant)',
        ...otherSkills.map((s) => `- **${s.name}**: ${s.description}`),
      );
    }

    return parts.join('\n');
  }

  private async buildFileContextBlock(
    files: ChatMessage['files'],
  ): Promise<string> {
    if (!files || files.length === 0) return '';
    const blocks: string[] = [];
    for (const file of files) {
      try {
        const raw = await fs.readFile(file.path, 'utf8');
        const truncated =
          raw.length > 24_000
            ? `${raw.slice(0, 24_000)}\n... [truncated]`
            : raw;
        blocks.push(
          `<attached_file path="${file.relativePath}">\n${truncated}\n</attached_file>`,
        );
      } catch (err) {
        blocks.push(
          `<attached_file path="${file.relativePath}">[Unable to read file: ${err instanceof Error ? err.message : String(err)}]</attached_file>`,
        );
      }
    }
    return blocks.join('\n\n');
  }

  private async buildOpenAIMessages(opts: {
    conversation: Conversation;
    systemPrompt: string;
    supportsVision: boolean;
  }): Promise<OpenAIChatMessage[]> {
    const out: OpenAIChatMessage[] = [
      { role: 'system', content: opts.systemPrompt },
    ];

    for (const msg of opts.conversation.messages) {
      if (msg.role === 'user') {
        const fileContext = await this.buildFileContextBlock(msg.files);
        const textBody = [msg.content.trim(), fileContext]
          .filter(Boolean)
          .join('\n\n');

        if (opts.supportsVision && msg.images && msg.images.length > 0) {
          const parts: OpenAIContentPart[] = [];
          if (textBody) {
            parts.push({ type: 'text', text: textBody });
          } else {
            parts.push({
              type: 'text',
              text: '请分析这些截图中的内容或报错信息。',
            });
          }
          for (const img of msg.images) {
            const dataUrl = await this.storage.getAttachmentDataUrl(
              img.relativePath,
            );
            if (dataUrl) {
              parts.push({
                type: 'image_url',
                image_url: { url: dataUrl, detail: 'high' },
              });
            }
          }
          out.push({ role: 'user', content: parts });
        } else {
          const imgNote =
            msg.images && msg.images.length > 0 && !opts.supportsVision
              ? `\n\n[Note: User attached ${msg.images.length} image(s), but the selected model profile has Vision disabled.]`
              : '';
          out.push({
            role: 'user',
            content: (textBody || '(empty message)') + imgNote,
          });
        }
      } else if (msg.role === 'assistant') {
        const summaryToolNotes =
          msg.toolCalls && msg.toolCalls.length > 0
            ? `\n\n[Previous tools used: ${msg.toolCalls.map((t) => `${t.name}(${t.status})`).join(', ')}]`
            : '';
        out.push({
          role: 'assistant',
          content: (msg.content || '') + summaryToolNotes,
        });
      }
    }

    return out;
  }

  private async executeTool(opts: {
    toolCall: ToolCallRecord;
    workspacePath: string;
    allSkills: LocalSkill[];
    conversationId: string;
    messageId: string;
    signal: AbortSignal;
  }): Promise<{ output: string; diff?: string; targetPath?: string }> {
    const args = opts.toolCall.parsedArgs ?? {};
    const str = (key: string, fallback = ''): string => {
      const val = args[key];
      return typeof val === 'string' ? val : fallback;
    };
    const num = (key: string): number | undefined => {
      const val = args[key];
      return typeof val === 'number' && Number.isFinite(val) ? val : undefined;
    };

    switch (opts.toolCall.name) {
      case 'read_file': {
        const target = str('path');
        if (!target) throw new Error('Missing required argument: path');
        const res = await readFileWithLines(
          opts.workspacePath,
          target,
          num('start_line'),
          num('end_line'),
        );
        return { output: res.content, targetPath: target };
      }

      case 'write_file': {
        const target = str('path');
        const content = str('content');
        if (!target) throw new Error('Missing required argument: path');
        const res = await writeFileWithDiff(opts.workspacePath, target, content);
        return {
          output: `Successfully wrote ${res.relativePath} (${content.length} chars).`,
          diff: res.diff,
          targetPath: res.relativePath,
        };
      }

      case 'edit_file': {
        const target = str('path');
        const oldStr = str('target');
        const newStr = str('replacement');
        const replaceAll = Boolean(args.replace_all);
        if (!target) throw new Error('Missing required argument: path');
        const res = await editFileWithDiff(
          opts.workspacePath,
          target,
          oldStr,
          newStr,
          replaceAll,
        );
        return {
          output: `Edited ${res.relativePath} (${res.occurrences} replacement${res.occurrences > 1 ? 's' : ''}).`,
          diff: res.diff,
          targetPath: res.relativePath,
        };
      }

      case 'list_directory': {
        const sub = str('path', '.');
        const depth = Math.min(4, Math.max(1, num('depth') ?? 2));
        const targetDir = path.isAbsolute(sub)
          ? sub
          : path.resolve(opts.workspacePath, sub);
        const rel = path.relative(path.resolve(opts.workspacePath), targetDir);
        if (rel.startsWith('..') || path.isAbsolute(rel)) {
          throw new Error(`Directory "${sub}" is outside active workspace`);
        }
        const tree = await listWorkspaceTree(targetDir, depth);
        const lines: string[] = [];
        const render = (nodes: typeof tree, indent: string) => {
          for (const n of nodes) {
            lines.push(`${indent}${n.isDirectory ? `${n.name}/` : n.name}`);
            if (n.children && n.children.length > 0) {
              render(n.children, `${indent}  `);
            }
          }
        };
        render(tree, '');
        return {
          output: lines.length > 0 ? lines.join('\n') : '(empty directory)',
          targetPath: sub,
        };
      }

      case 'find_files': {
        const query = str('query');
        const found = await searchWorkspaceFiles(opts.workspacePath, query, 50);
        if (found.length === 0) {
          return { output: `No files matching "${query}".` };
        }
        return { output: found.map((f) => f.relativePath).join('\n') };
      }

      case 'grep_search': {
        const pattern = str('pattern');
        if (!pattern) throw new Error('Missing required argument: pattern');
        const sub = str('path') || undefined;
        const output = await grepSearch(opts.workspacePath, pattern, sub);
        return { output, targetPath: sub };
      }

      case 'run_command': {
        const command = str('command');
        if (!command) throw new Error('Missing required argument: command');
        const timeoutSec = Math.min(300, Math.max(5, num('timeout_seconds') ?? 60));
        const res = await runShellCommand({
          command,
          cwd: opts.workspacePath,
          timeoutMs: timeoutSec * 1000,
          signal: opts.signal,
          onChunk: (chunk) => {
            this.emit({
              type: 'tool_output_delta',
              conversationId: opts.conversationId,
              messageId: opts.messageId,
              toolCallId: opts.toolCall.id,
              chunk,
            });
          },
        });
        return {
          output: `Exit code: ${res.exitCode}\n${res.output}`,
        };
      }

      case 'read_skill': {
        const name = str('name').trim().toLowerCase();
        const match = opts.allSkills.find(
          (s) => s.name.toLowerCase() === name || s.id === name,
        );
        if (!match) {
          return {
            output: `Skill "${str('name')}" not found. Available: ${opts.allSkills.map((s) => s.name).join(', ') || 'none'}`,
          };
        }
        return {
          output: `# Skill: ${match.name}\nPath: ${match.filePath}\n\n${match.body}`,
          targetPath: match.filePath,
        };
      }

      default:
        throw new Error(`Unknown tool: ${opts.toolCall.name}`);
    }
  }

  async sendMessage(payload: SendMessagePayload): Promise<void> {
    // Cancel any existing run on this conversation first
    if (this.activeRuns.has(payload.conversationId)) {
      this.abort(payload.conversationId);
    }

    const config = await this.storage.getConfig();
    let conversation = await this.storage.getConversation(payload.conversationId);
    if (!conversation) {
      throw new Error(`Conversation ${payload.conversationId} not found`);
    }

    const profileId =
      payload.modelProfileId || conversation.modelProfileId || config.activeProfileId;
    const profile =
      config.profiles.find((p) => p.id === profileId) || config.profiles[0];

    const permissionMode: PermissionMode =
      payload.permissionMode || conversation.permissionMode || config.defaultPermissionMode;

    // Persist thread settings if updated
    if (
      conversation.modelProfileId !== profile.id ||
      conversation.permissionMode !== permissionMode
    ) {
      conversation.modelProfileId = profile.id;
      conversation.permissionMode = permissionMode;
    }

    // Merge pinned skills + per-message /skill invocations
    const combinedSkillIds = Array.from(
      new Set([...(conversation.activeSkillIds || []), ...(payload.skillIds || [])]),
    );

    // 1. Immediately persist user message so history is never lost
    const userMessage: ChatMessage = {
      id: `msg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      role: 'user',
      content: payload.content,
      images: payload.images,
      files: payload.files,
      skillIds: payload.skillIds,
      createdAt: Date.now(),
    };
    const appended = await this.storage.appendMessage(conversation.id, userMessage);
    conversation = appended.conversation;

    // 2. Scan local skills for prompt injection & read_skill tool
    const allSkills = await this.skills.scanSkills({
      configuredDirs: config.skillDirectories,
      workspacePath: conversation.workspacePath,
      autoDetect: config.autoDetectCommonSkills,
    });

    const systemPrompt = this.buildSystemPrompt({
      profile,
      workspacePath: conversation.workspacePath,
      permissionMode,
      allSkills,
      activeSkillIds: combinedSkillIds,
    });

    const assistantMessage: ChatMessage = {
      id: `msg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      role: 'assistant',
      content: '',
      reasoning: '',
      toolCalls: [],
      modelName: `${profile.name} (${profile.model})`,
      createdAt: Date.now(),
    };

    const run: ActiveRun = {
      controller: new AbortController(),
      sessionAutoApproved: permissionMode === 'auto',
      pendingApprovals: new Map(),
    };
    this.activeRuns.set(conversation.id, run);

    this.emit({
      type: 'assistant_start',
      conversationId: conversation.id,
      message: { ...assistantMessage },
    });

    try {
      const apiMessages = await this.buildOpenAIMessages({
        conversation,
        systemPrompt,
        supportsVision: profile.supportsVision,
      });

      const tools =
        permissionMode === 'chat' || !profile.supportsTools
          ? undefined
          : AGENT_TOOL_DEFINITIONS;

      const maxSteps = Math.max(1, Math.min(32, config.maxAgentSteps || 16));
      let totalPromptTokens = 0;
      let totalCompletionTokens = 0;

      for (let step = 0; step < maxSteps; step++) {
        if (run.controller.signal.aborted) {
          assistantMessage.aborted = true;
          break;
        }

        // Add subtle spacing when model writes text across multiple tool turns
        if (step > 0 && assistantMessage.content.trim().length > 0 && !assistantMessage.content.endsWith('\n\n')) {
          const sep = '\n\n';
          assistantMessage.content += sep;
          this.emit({
            type: 'text_delta',
            conversationId: conversation.id,
            messageId: assistantMessage.id,
            delta: sep,
          });
        }

        const result = await streamOpenAIChatCompletion({
          profile,
          messages: apiMessages,
          tools,
          signal: run.controller.signal,
          callbacks: {
            onTextDelta: (delta) => {
              assistantMessage.content += delta;
              this.emit({
                type: 'text_delta',
                conversationId: conversation.id,
                messageId: assistantMessage.id,
                delta,
              });
            },
            onReasoningDelta: (delta) => {
              assistantMessage.reasoning = (assistantMessage.reasoning || '') + delta;
              this.emit({
                type: 'reasoning_delta',
                conversationId: conversation.id,
                messageId: assistantMessage.id,
                delta,
              });
            },
          },
        });

        if (result.usage) {
          totalPromptTokens += result.usage.promptTokens;
          totalCompletionTokens += result.usage.completionTokens;
          assistantMessage.usage = {
            promptTokens: totalPromptTokens,
            completionTokens: totalCompletionTokens,
            totalTokens: totalPromptTokens + totalCompletionTokens,
          };
        }

        if (!result.toolCalls || result.toolCalls.length === 0) {
          break;
        }

        // Append assistant tool_calls turn to API history
        apiMessages.push({
          role: 'assistant',
          content: result.content || null,
          tool_calls: result.toolCalls,
        });

        for (const rawTc of result.toolCalls) {
          if (run.controller.signal.aborted) {
            assistantMessage.aborted = true;
            break;
          }

          const tcRecord = await this.handleSingleToolCall({
            rawTc,
            run,
            permissionMode,
            workspacePath: conversation.workspacePath,
            allSkills,
            conversationId: conversation.id,
            messageId: assistantMessage.id,
          });

          assistantMessage.toolCalls = [
            ...(assistantMessage.toolCalls || []).filter((t) => t.id !== tcRecord.id),
            tcRecord,
          ];

          const toolResultText =
            tcRecord.status === 'denied'
              ? 'User denied execution of this tool call. Ask the user how they would like to proceed.'
              : tcRecord.status === 'error'
                ? `Error: ${tcRecord.error}`
                : tcRecord.output || '(ok)';

          apiMessages.push({
            role: 'tool',
            tool_call_id: rawTc.id,
            name: rawTc.function.name,
            content: toolResultText,
          });
        }

        // Checkpoint progress after each tool step
        await this.storage.upsertMessage(conversation.id, assistantMessage);
      }

      const saved = await this.storage.upsertMessage(
        conversation.id,
        assistantMessage,
      );
      this.emit({
        type: 'assistant_done',
        conversationId: conversation.id,
        message: assistantMessage,
        conversationMeta: saved.meta,
      });
    } catch (err) {
      const isAbort =
        run.controller.signal.aborted ||
        (err instanceof Error && err.name === 'AbortError');
      if (isAbort) {
        assistantMessage.aborted = true;
        if (!assistantMessage.content.trim()) {
          assistantMessage.content = '_已停止生成_';
        }
        const saved = await this.storage.upsertMessage(
          conversation.id,
          assistantMessage,
        );
        this.emit({
          type: 'assistant_done',
          conversationId: conversation.id,
          message: assistantMessage,
          conversationMeta: saved.meta,
        });
      } else {
        const message = err instanceof Error ? err.message : String(err);
        assistantMessage.isError = true;
        assistantMessage.content = assistantMessage.content
          ? `${assistantMessage.content}\n\n> **Error:** ${message}`
          : `请求失败：${message}`;
        const saved = await this.storage.upsertMessage(
          conversation.id,
          assistantMessage,
        );
        this.emit({
          type: 'error',
          conversationId: conversation.id,
          messageId: assistantMessage.id,
          error: message,
        });
        this.emit({
          type: 'assistant_done',
          conversationId: conversation.id,
          message: assistantMessage,
          conversationMeta: saved.meta,
        });
      }
    } finally {
      this.activeRuns.delete(conversation.id);
    }
  }

  private async handleSingleToolCall(opts: {
    rawTc: OpenAIToolCallPayload;
    run: ActiveRun;
    permissionMode: PermissionMode;
    workspacePath: string;
    allSkills: LocalSkill[];
    conversationId: string;
    messageId: string;
  }): Promise<ToolCallRecord> {
    const parsedArgs = safeJsonParse<Record<string, unknown>>(
      opts.rawTc.function.arguments,
      {},
    );
    const tcRecord: ToolCallRecord = {
      id: opts.rawTc.id,
      name: opts.rawTc.function.name,
      argumentsJson: opts.rawTc.function.arguments,
      parsedArgs,
      status: 'running',
      targetPath:
        typeof parsedArgs?.path === 'string' ? parsedArgs.path : undefined,
      startedAt: Date.now(),
    };

    const needsApproval =
      opts.permissionMode === 'ask' &&
      !opts.run.sessionAutoApproved &&
      MUTATING_TOOLS.has(tcRecord.name);

    if (needsApproval) {
      // Pre-compute diff preview so the user sees exact code changes before approving
      try {
        if (tcRecord.name === 'write_file' && typeof parsedArgs?.path === 'string' && typeof parsedArgs?.content === 'string') {
          const preview = await previewWriteFileDiff(
            opts.workspacePath,
            parsedArgs.path,
            parsedArgs.content,
          );
          tcRecord.diff = preview.diff;
          tcRecord.targetPath = preview.relativePath;
        } else if (
          tcRecord.name === 'edit_file' &&
          typeof parsedArgs?.path === 'string' &&
          typeof parsedArgs?.target === 'string' &&
          typeof parsedArgs?.replacement === 'string'
        ) {
          const preview = await previewEditFileDiff(
            opts.workspacePath,
            parsedArgs.path,
            parsedArgs.target,
            parsedArgs.replacement,
            Boolean(parsedArgs.replace_all),
          );
          tcRecord.diff = preview.diff;
          tcRecord.targetPath = preview.relativePath;
        }
      } catch {
        // Preview failure will be surfaced if approved and executed
      }

      tcRecord.status = 'pending_approval';
      this.emit({
        type: 'approval_required',
        conversationId: opts.conversationId,
        messageId: opts.messageId,
        toolCall: { ...tcRecord },
      });

      const decision = await new Promise<ApprovalDecision['decision']>(
        (resolve) => {
          opts.run.pendingApprovals.set(tcRecord.id, { resolve });
        },
      );

      if (decision === 'deny' || opts.run.controller.signal.aborted) {
        tcRecord.status = 'denied';
        tcRecord.finishedAt = Date.now();
        this.emit({
          type: 'tool_call_update',
          conversationId: opts.conversationId,
          messageId: opts.messageId,
          toolCall: { ...tcRecord },
        });
        return tcRecord;
      }
    }

    tcRecord.status = 'running';
    this.emit({
      type: 'tool_call_update',
      conversationId: opts.conversationId,
      messageId: opts.messageId,
      toolCall: { ...tcRecord },
    });

    try {
      const result = await this.executeTool({
        toolCall: tcRecord,
        workspacePath: opts.workspacePath,
        allSkills: opts.allSkills,
        conversationId: opts.conversationId,
        messageId: opts.messageId,
        signal: opts.run.controller.signal,
      });
      tcRecord.status = 'completed';
      tcRecord.output = result.output;
      if (result.diff) tcRecord.diff = result.diff;
      if (result.targetPath) tcRecord.targetPath = result.targetPath;
      tcRecord.finishedAt = Date.now();
    } catch (err) {
      tcRecord.status = 'error';
      tcRecord.error = err instanceof Error ? err.message : String(err);
      tcRecord.finishedAt = Date.now();
    }

    this.emit({
      type: 'tool_call_update',
      conversationId: opts.conversationId,
      messageId: opts.messageId,
      toolCall: { ...tcRecord },
    });

    return tcRecord;
  }
}
