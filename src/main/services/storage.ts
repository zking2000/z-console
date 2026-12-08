import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type {
  AppConfig,
  ChatMessage,
  Conversation,
  ConversationMeta,
  ImageAttachment,
  ModelProfile,
  PermissionMode,
} from '@shared/types';
import { deriveThreadTitle } from '@shared/utils';

const DEFAULT_PROFILES: ModelProfile[] = [
  {
    id: 'openai-gpt4o',
    name: 'OpenAI GPT-4o (Vision)',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4o',
    supportsVision: true,
    supportsTools: true,
    temperature: 0.2,
    maxTokens: 4096,
  },
  {
    id: 'custom-proxy',
    name: '自定义中转 / OpenAI 兼容',
    baseUrl: 'https://api.openai.com/v1',
    apiKey: '',
    model: 'gpt-4.1',
    supportsVision: true,
    supportsTools: true,
    temperature: 0.2,
    maxTokens: 8192,
  },
  {
    id: 'local-ollama',
    name: '本地 Ollama (Qwen / Llama)',
    baseUrl: 'http://127.0.0.1:11434/v1',
    apiKey: 'ollama',
    model: 'qwen2.5-vl:latest',
    supportsVision: true,
    supportsTools: true,
    temperature: 0.2,
    maxTokens: 4096,
  },
];

export function createDefaultConfig(homeDir = os.homedir()): AppConfig {
  return {
    activeProfileId: DEFAULT_PROFILES[0].id,
    profiles: DEFAULT_PROFILES.map((p) => ({ ...p })),
    skillDirectories: [],
    recentWorkspaces: [],
    defaultWorkspace: homeDir,
    defaultPermissionMode: 'ask',
    theme: 'dark',
    autoDetectCommonSkills: true,
    preserveOriginalImageResolution: true,
    maxAgentSteps: 16,
  };
}

function extFromMime(mimeType: string): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('jpeg') || lower.includes('jpg')) return 'jpg';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('gif')) return 'gif';
  if (lower.includes('bmp')) return 'bmp';
  return 'png';
}

export function mimeFromExt(filePath: string): string {
  const ext = path.extname(filePath).toLowerCase();
  switch (ext) {
    case '.png':
      return 'image/png';
    case '.jpg':
    case '.jpeg':
      return 'image/jpeg';
    case '.webp':
      return 'image/webp';
    case '.gif':
      return 'image/gif';
    case '.bmp':
      return 'image/bmp';
    default:
      return 'image/png';
  }
}

async function atomicWriteJson(filePath: string, data: unknown): Promise<void> {
  await fs.mkdir(path.dirname(filePath), { recursive: true });
  const tmpPath = `${filePath}.${crypto.randomBytes(6).toString('hex')}.tmp`;
  await fs.writeFile(tmpPath, JSON.stringify(data, null, 2), 'utf8');
  await fs.rename(tmpPath, filePath);
}

async function readJsonSafe<T>(filePath: string): Promise<T | null> {
  try {
    const raw = await fs.readFile(filePath, 'utf8');
    return JSON.parse(raw) as T;
  } catch {
    return null;
  }
}

export class StorageService {
  readonly baseDir: string;
  readonly configPath: string;
  readonly conversationsDir: string;
  readonly indexPath: string;
  readonly attachmentsDir: string;

  constructor(baseDir: string) {
    this.baseDir = baseDir;
    this.configPath = path.join(baseDir, 'config.json');
    this.conversationsDir = path.join(baseDir, 'conversations');
    this.indexPath = path.join(this.conversationsDir, 'index.json');
    this.attachmentsDir = path.join(baseDir, 'attachments');
  }

  async ensureDirs(): Promise<void> {
    await Promise.all([
      fs.mkdir(this.baseDir, { recursive: true }),
      fs.mkdir(this.conversationsDir, { recursive: true }),
      fs.mkdir(this.attachmentsDir, { recursive: true }),
    ]);
  }

  async getConfig(): Promise<AppConfig> {
    await this.ensureDirs();
    const saved = await readJsonSafe<Partial<AppConfig>>(this.configPath);
    const defaults = createDefaultConfig();
    if (!saved) {
      await atomicWriteJson(this.configPath, defaults);
      return defaults;
    }
    const merged: AppConfig = {
      ...defaults,
      ...saved,
      profiles:
        Array.isArray(saved.profiles) && saved.profiles.length > 0
          ? saved.profiles
          : defaults.profiles,
      skillDirectories: Array.isArray(saved.skillDirectories)
        ? saved.skillDirectories
        : [],
      recentWorkspaces: Array.isArray(saved.recentWorkspaces)
        ? saved.recentWorkspaces
        : [],
    };
    if (!merged.profiles.some((p) => p.id === merged.activeProfileId)) {
      merged.activeProfileId = merged.profiles[0].id;
    }
    return merged;
  }

  async saveConfig(config: AppConfig): Promise<AppConfig> {
    await this.ensureDirs();
    const normalized: AppConfig = {
      ...config,
      profiles:
        config.profiles.length > 0
          ? config.profiles
          : createDefaultConfig().profiles,
      skillDirectories: Array.from(
        new Set(config.skillDirectories.map((d) => d.trim()).filter(Boolean)),
      ),
      recentWorkspaces: Array.from(
        new Set(config.recentWorkspaces.map((d) => d.trim()).filter(Boolean)),
      ).slice(0, 12),
    };
    if (!normalized.profiles.some((p) => p.id === normalized.activeProfileId)) {
      normalized.activeProfileId = normalized.profiles[0].id;
    }
    await atomicWriteJson(this.configPath, normalized);
    return normalized;
  }

  async recordRecentWorkspace(workspacePath: string): Promise<void> {
    if (!workspacePath) return;
    const cfg = await this.getConfig();
    const next = [
      workspacePath,
      ...cfg.recentWorkspaces.filter((w) => w !== workspacePath),
    ].slice(0, 12);
    await this.saveConfig({
      ...cfg,
      defaultWorkspace: workspacePath,
      recentWorkspaces: next,
    });
  }

  private conversationFilePath(id: string): string {
    const safeId = id.replace(/[^a-zA-Z0-9_-]/g, '');
    return path.join(this.conversationsDir, `${safeId}.json`);
  }

  async listConversations(): Promise<ConversationMeta[]> {
    await this.ensureDirs();
    const list = await readJsonSafe<ConversationMeta[]>(this.indexPath);
    if (!Array.isArray(list)) {
      return [];
    }
    return list.sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
  }

  private async saveIndex(items: ConversationMeta[]): Promise<void> {
    const sorted = [...items].sort((a, b) => {
      if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
      return b.updatedAt - a.updatedAt;
    });
    await atomicWriteJson(this.indexPath, sorted);
  }

  async getConversation(id: string): Promise<Conversation | null> {
    await this.ensureDirs();
    return readJsonSafe<Conversation>(this.conversationFilePath(id));
  }

  async createConversation(opts?: {
    workspacePath?: string;
    modelProfileId?: string;
    permissionMode?: PermissionMode;
    activeSkillIds?: string[];
  }): Promise<Conversation> {
    await this.ensureDirs();
    const cfg = await this.getConfig();
    const now = Date.now();
    const id = `conv_${now}_${crypto.randomBytes(4).toString('hex')}`;
    const workspacePath = opts?.workspacePath || cfg.defaultWorkspace || os.homedir();
    const conv: Conversation = {
      id,
      title: '新对话',
      workspacePath,
      modelProfileId: opts?.modelProfileId || cfg.activeProfileId,
      permissionMode: opts?.permissionMode || cfg.defaultPermissionMode,
      activeSkillIds: opts?.activeSkillIds ? [...opts.activeSkillIds] : [],
      pinned: false,
      messageCount: 0,
      hasImages: false,
      preview: '',
      createdAt: now,
      updatedAt: now,
      messages: [],
    };
    await this.saveConversation(conv);
    return conv;
  }

  extractMeta(conv: Conversation): ConversationMeta {
    const lastUserOrAssistant = [...conv.messages]
      .reverse()
      .find((m) => m.role === 'assistant' || m.role === 'user');
    const preview = lastUserOrAssistant
      ? lastUserOrAssistant.content.replace(/\s+/g, ' ').trim().slice(0, 120)
      : '';
    const hasImages = conv.messages.some(
      (m) => Array.isArray(m.images) && m.images.length > 0,
    );
    return {
      id: conv.id,
      title: conv.title,
      workspacePath: conv.workspacePath,
      modelProfileId: conv.modelProfileId,
      permissionMode: conv.permissionMode,
      activeSkillIds: conv.activeSkillIds,
      pinned: conv.pinned,
      messageCount: conv.messages.length,
      hasImages,
      preview,
      createdAt: conv.createdAt,
      updatedAt: conv.updatedAt,
    };
  }

  async saveConversation(conv: Conversation): Promise<ConversationMeta> {
    await this.ensureDirs();
    const meta = this.extractMeta(conv);
    const synced: Conversation = { ...conv, ...meta };
    await atomicWriteJson(this.conversationFilePath(conv.id), synced);

    const existing = await this.listConversations();
    const next = existing.filter((item) => item.id !== conv.id);
    next.push(meta);
    await this.saveIndex(next);
    return meta;
  }

  async appendMessage(
    conversationId: string,
    message: ChatMessage,
  ): Promise<{ conversation: Conversation; meta: ConversationMeta }> {
    const conv = await this.getConversation(conversationId);
    if (!conv) {
      throw new Error(`Conversation ${conversationId} not found`);
    }
    conv.messages.push(message);
    conv.updatedAt = Date.now();
    if (
      conv.title === '新对话' &&
      message.role === 'user' &&
      (message.content.trim().length > 0 || (message.images?.length ?? 0) > 0)
    ) {
      conv.title = deriveThreadTitle(
        message.content,
        message.images?.length ?? 0,
      );
    }
    const meta = await this.saveConversation(conv);
    return { conversation: { ...conv, ...meta }, meta };
  }

  async upsertMessage(
    conversationId: string,
    message: ChatMessage,
  ): Promise<{ conversation: Conversation; meta: ConversationMeta }> {
    const conv = await this.getConversation(conversationId);
    if (!conv) {
      throw new Error(`Conversation ${conversationId} not found`);
    }
    const idx = conv.messages.findIndex((m) => m.id === message.id);
    if (idx >= 0) {
      conv.messages[idx] = message;
    } else {
      conv.messages.push(message);
    }
    conv.updatedAt = Date.now();
    const meta = await this.saveConversation(conv);
    return { conversation: { ...conv, ...meta }, meta };
  }

  async updateConversationMeta(
    id: string,
    patch: Partial<
      Pick<
        ConversationMeta,
        'title' | 'pinned' | 'workspacePath' | 'modelProfileId' | 'permissionMode' | 'activeSkillIds'
      >
    >,
  ): Promise<ConversationMeta | null> {
    const conv = await this.getConversation(id);
    if (!conv) return null;
    if (patch.title !== undefined) conv.title = patch.title.trim() || '新对话';
    if (patch.pinned !== undefined) conv.pinned = patch.pinned;
    if (patch.workspacePath !== undefined) conv.workspacePath = patch.workspacePath;
    if (patch.modelProfileId !== undefined) conv.modelProfileId = patch.modelProfileId;
    if (patch.permissionMode !== undefined) conv.permissionMode = patch.permissionMode;
    if (patch.activeSkillIds !== undefined) conv.activeSkillIds = patch.activeSkillIds;
    conv.updatedAt = Date.now();
    return this.saveConversation(conv);
  }

  async deleteConversation(id: string): Promise<boolean> {
    await this.ensureDirs();
    const list = await this.listConversations();
    const filtered = list.filter((c) => c.id !== id);
    await this.saveIndex(filtered);
    try {
      await fs.unlink(this.conversationFilePath(id));
      return true;
    } catch {
      return false;
    }
  }

  async saveImageBuffer(
    buffer: Buffer,
    mimeType: string,
    meta?: { name?: string; width?: number; height?: number },
  ): Promise<ImageAttachment> {
    await this.ensureDirs();
    const hash = crypto.createHash('sha256').update(buffer).digest('hex');
    const ext = extFromMime(mimeType);
    const fileName = `${hash}.${ext}`;
    const fullPath = path.join(this.attachmentsDir, fileName);

    try {
      await fs.access(fullPath);
    } catch {
      await fs.writeFile(fullPath, buffer);
    }

    return {
      id: `img_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      hash,
      name: meta?.name || `screenshot-${hash.slice(0, 8)}.${ext}`,
      mimeType,
      size: buffer.byteLength,
      width: meta?.width,
      height: meta?.height,
      relativePath: fileName,
    };
  }

  async saveImageFromDataUrl(
    dataUrl: string,
    meta?: { name?: string; width?: number; height?: number },
  ): Promise<ImageAttachment> {
    const match = /^data:([^;]+);base64,(.+)$/s.exec(dataUrl.trim());
    if (!match) {
      throw new Error('Invalid image data URL');
    }
    const mimeType = match[1];
    const buffer = Buffer.from(match[2], 'base64');
    return this.saveImageBuffer(buffer, mimeType, meta);
  }

  resolveAttachmentPath(relativePath: string): string {
    const safeName = path.basename(relativePath);
    return path.join(this.attachmentsDir, safeName);
  }

  async getAttachmentDataUrl(relativePath: string): Promise<string | null> {
    try {
      const fullPath = this.resolveAttachmentPath(relativePath);
      const buf = await fs.readFile(fullPath);
      const mime = mimeFromExt(fullPath);
      return `data:${mime};base64,${buf.toString('base64')}`;
    } catch {
      return null;
    }
  }

  formatConversationAsMarkdown(conv: Conversation): string {
    const lines: string[] = [
      `# ${conv.title}`,
      '',
      `- **Workspace**: \`${conv.workspacePath}\``,
      `- **Updated**: ${new Date(conv.updatedAt).toLocaleString()}`,
      `- **Messages**: ${conv.messages.length}`,
      '',
      '---',
      '',
    ];

    for (const msg of conv.messages) {
      const roleLabel =
        msg.role === 'user'
          ? '## User'
          : msg.role === 'assistant'
            ? `## Assistant${msg.modelName ? ` (${msg.modelName})` : ''}`
            : '## System';
      lines.push(roleLabel, '');

      if (msg.images?.length) {
        lines.push(
          `> Attached images: ${msg.images.map((i) => `\`${i.name}\``).join(', ')}`,
          '',
        );
      }
      if (msg.files?.length) {
        lines.push(
          `> Attached files: ${msg.files.map((f) => `\`${f.relativePath}\``).join(', ')}`,
          '',
        );
      }
      if (msg.reasoning) {
        lines.push('<details><summary>Reasoning</summary>', '', msg.reasoning, '', '</details>', '');
      }
      if (msg.content) {
        lines.push(msg.content, '');
      }
      if (msg.toolCalls?.length) {
        for (const tc of msg.toolCalls) {
          lines.push(
            `### Tool: \`${tc.name}\` (${tc.status})`,
            '',
            '```json',
            tc.argumentsJson,
            '```',
            '',
          );
          if (tc.diff) {
            lines.push('```diff', tc.diff, '```', '');
          }
          if (tc.output) {
            lines.push('```text', tc.output.slice(0, 4000), '```', '');
          }
          if (tc.error) {
            lines.push(`> Error: ${tc.error}`, '');
          }
        }
      }
      lines.push('---', '');
    }

    return lines.join('\n');
  }
}
