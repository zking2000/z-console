export type PermissionMode = 'ask' | 'auto' | 'chat';

export type ThemeMode = 'dark' | 'light';

export interface ModelProfile {
  id: string;
  name: string;
  baseUrl: string;
  apiKey: string;
  model: string;
  supportsVision: boolean;
  supportsTools: boolean;
  temperature: number;
  maxTokens: number;
  extraHeaders?: Record<string, string>;
  systemPrompt?: string;
}

export interface AppConfig {
  activeProfileId: string;
  profiles: ModelProfile[];
  skillDirectories: string[];
  recentWorkspaces: string[];
  defaultWorkspace: string;
  defaultPermissionMode: PermissionMode;
  theme: ThemeMode;
  autoDetectCommonSkills: boolean;
  preserveOriginalImageResolution: boolean;
  maxAgentSteps: number;
}

export interface ImageAttachment {
  id: string;
  hash: string;
  name: string;
  mimeType: string;
  size: number;
  width?: number;
  height?: number;
  relativePath: string;
}

export interface FileAttachment {
  id: string;
  path: string;
  relativePath: string;
  name: string;
  size: number;
  preview?: string;
}

export type ToolCallStatus =
  | 'pending_approval'
  | 'running'
  | 'completed'
  | 'denied'
  | 'error';

export interface ToolCallRecord {
  id: string;
  name: string;
  argumentsJson: string;
  parsedArgs?: Record<string, unknown>;
  status: ToolCallStatus;
  output?: string;
  error?: string;
  diff?: string;
  targetPath?: string;
  startedAt: number;
  finishedAt?: number;
}

export interface TokenUsage {
  promptTokens: number;
  completionTokens: number;
  totalTokens: number;
}

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  reasoning?: string;
  images?: ImageAttachment[];
  files?: FileAttachment[];
  skillIds?: string[];
  toolCalls?: ToolCallRecord[];
  usage?: TokenUsage;
  modelName?: string;
  createdAt: number;
  isError?: boolean;
  aborted?: boolean;
}

export interface ConversationMeta {
  id: string;
  title: string;
  workspacePath: string;
  modelProfileId: string;
  permissionMode: PermissionMode;
  activeSkillIds: string[];
  pinned: boolean;
  messageCount: number;
  hasImages: boolean;
  preview: string;
  createdAt: number;
  updatedAt: number;
}

export interface Conversation extends ConversationMeta {
  messages: ChatMessage[];
}

export interface LocalSkill {
  id: string;
  name: string;
  description: string;
  filePath: string;
  rootDir: string;
  source: 'workspace' | 'configured' | 'auto-detected';
  tags: string[];
  content: string;
  body: string;
  updatedAt: number;
}

export interface FileTreeNode {
  name: string;
  path: string;
  relativePath: string;
  isDirectory: boolean;
  size?: number;
  children?: FileTreeNode[];
}

export interface SendMessagePayload {
  conversationId: string;
  content: string;
  images: ImageAttachment[];
  files: FileAttachment[];
  skillIds: string[];
  modelProfileId?: string;
  permissionMode?: PermissionMode;
}

export interface ApprovalDecision {
  conversationId: string;
  toolCallId: string;
  decision: 'approve' | 'approve_session' | 'deny';
}

export interface ConnectionTestResult {
  ok: boolean;
  latencyMs: number;
  message: string;
  availableModels?: string[];
}

export type AgentEvent =
  | {
      type: 'assistant_start';
      conversationId: string;
      message: ChatMessage;
    }
  | {
      type: 'text_delta';
      conversationId: string;
      messageId: string;
      delta: string;
    }
  | {
      type: 'reasoning_delta';
      conversationId: string;
      messageId: string;
      delta: string;
    }
  | {
      type: 'tool_call_update';
      conversationId: string;
      messageId: string;
      toolCall: ToolCallRecord;
    }
  | {
      type: 'tool_output_delta';
      conversationId: string;
      messageId: string;
      toolCallId: string;
      chunk: string;
    }
  | {
      type: 'approval_required';
      conversationId: string;
      messageId: string;
      toolCall: ToolCallRecord;
    }
  | {
      type: 'assistant_done';
      conversationId: string;
      message: ChatMessage;
      conversationMeta: ConversationMeta;
    }
  | {
      type: 'error';
      conversationId: string;
      messageId?: string;
      error: string;
    };

export interface ZConsoleAPI {
  // Config & Models
  getConfig: () => Promise<AppConfig>;
  saveConfig: (config: AppConfig) => Promise<AppConfig>;
  testModelConnection: (profile: ModelProfile) => Promise<ConnectionTestResult>;

  // Conversations
  listConversations: () => Promise<ConversationMeta[]>;
  getConversation: (id: string) => Promise<Conversation | null>;
  createConversation: (opts?: {
    workspacePath?: string;
    modelProfileId?: string;
    permissionMode?: PermissionMode;
    activeSkillIds?: string[];
  }) => Promise<Conversation>;
  updateConversationMeta: (
    id: string,
    patch: Partial<
      Pick<
        ConversationMeta,
        'title' | 'pinned' | 'workspacePath' | 'modelProfileId' | 'permissionMode' | 'activeSkillIds'
      >
    >,
  ) => Promise<ConversationMeta | null>;
  deleteConversation: (id: string) => Promise<boolean>;
  exportConversationMarkdown: (id: string) => Promise<{ savedPath?: string }>;

  // Attachments & Screenshots
  saveImageFromBase64: (payload: {
    dataUrl: string;
    name?: string;
    width?: number;
    height?: number;
  }) => Promise<ImageAttachment>;
  readClipboardImage: () => Promise<ImageAttachment | null>;
  captureScreenRegion: () => Promise<ImageAttachment | null>;
  pickImageFiles: () => Promise<ImageAttachment[]>;
  getAttachmentDataUrl: (relativePath: string) => Promise<string | null>;

  // Workspace & Local Files
  pickDirectory: (title?: string) => Promise<string | null>;
  listWorkspaceTree: (workspacePath: string, maxDepth?: number) => Promise<FileTreeNode[]>;
  searchWorkspaceFiles: (workspacePath: string, query: string) => Promise<FileAttachment[]>;
  readLocalFilePreview: (filePath: string, maxBytes?: number) => Promise<{ content: string; truncated: boolean; size: number }>;
  revealInFinder: (targetPath: string) => Promise<void>;

  // Local Skills
  scanSkills: (workspacePath?: string) => Promise<LocalSkill[]>;
  createLocalSkill: (payload: {
    directory: string;
    name: string;
    description: string;
    body: string;
  }) => Promise<LocalSkill>;
  updateLocalSkill: (filePath: string, content: string) => Promise<LocalSkill>;

  // Agent & Streaming
  sendMessage: (payload: SendMessagePayload) => Promise<void>;
  abortGeneration: (conversationId: string) => Promise<void>;
  respondToolApproval: (decision: ApprovalDecision) => Promise<void>;
  onAgentEvent: (listener: (event: AgentEvent) => void) => () => void;

  // App info
  getAppInfo: () => Promise<{ version: string; userDataDir: string; platform: string; homeDir: string }>;
}
