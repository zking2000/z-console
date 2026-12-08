import { useEffect, useState } from 'react';
import {
  CheckCircle2,
  Eye,
  EyeOff,
  Loader2,
  Moon,
  Plus,
  Plug,
  Sun,
  Trash2,
  X,
  XCircle,
} from 'lucide-react';
import type {
  AppConfig,
  ConnectionTestResult,
  ModelProfile,
  PermissionMode,
} from '@shared/types';

interface SettingsModalProps {
  open: boolean;
  config: AppConfig;
  userDataDir: string;
  onClose: () => void;
  onSave: (config: AppConfig) => Promise<void>;
}

export function SettingsModal({
  open,
  config,
  userDataDir,
  onClose,
  onSave,
}: SettingsModalProps) {
  const [draft, setDraft] = useState<AppConfig>(config);
  const [selectedProfileId, setSelectedProfileId] = useState<string>(
    config.activeProfileId,
  );
  const [tab, setTab] = useState<'models' | 'general'>('models');
  const [showKey, setShowKey] = useState(false);
  const [headersJson, setHeadersJson] = useState('{}');
  const [headersError, setHeadersError] = useState<string | null>(null);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<ConnectionTestResult | null>(null);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!open) return;
    setDraft(structuredClone(config));
    setSelectedProfileId(config.activeProfileId);
    setTestResult(null);
    setHeadersError(null);
  }, [open, config]);

  const selectedProfile =
    draft.profiles.find((p) => p.id === selectedProfileId) || draft.profiles[0];

  useEffect(() => {
    if (!selectedProfile) return;
    setHeadersJson(
      selectedProfile.extraHeaders && Object.keys(selectedProfile.extraHeaders).length > 0
        ? JSON.stringify(selectedProfile.extraHeaders, null, 2)
        : '{}',
    );
    setHeadersError(null);
    setTestResult(null);
  }, [selectedProfile?.id]);

  if (!open) return null;

  const updateSelectedProfile = (patch: Partial<ModelProfile>) => {
    if (!selectedProfile) return;
    setDraft((prev) => ({
      ...prev,
      profiles: prev.profiles.map((p) =>
        p.id === selectedProfile.id ? { ...p, ...patch } : p,
      ),
    }));
  };

  const handleAddProfile = () => {
    const id = `profile_${Date.now()}`;
    const next: ModelProfile = {
      id,
      name: `自定义模型 ${draft.profiles.length + 1}`,
      baseUrl: 'https://api.openai.com/v1',
      apiKey: '',
      model: 'gpt-4o',
      supportsVision: true,
      supportsTools: true,
      temperature: 0.2,
      maxTokens: 4096,
    };
    setDraft((prev) => ({
      ...prev,
      profiles: [...prev.profiles, next],
    }));
    setSelectedProfileId(id);
  };

  const handleDeleteProfile = (id: string) => {
    if (draft.profiles.length <= 1) return;
    const remaining = draft.profiles.filter((p) => p.id !== id);
    setDraft((prev) => ({
      ...prev,
      profiles: remaining,
      activeProfileId:
        prev.activeProfileId === id ? remaining[0].id : prev.activeProfileId,
    }));
    if (selectedProfileId === id) {
      setSelectedProfileId(remaining[0].id);
    }
  };

  const parseExtraHeaders = (): Record<string, string> | undefined => {
    const trimmed = headersJson.trim();
    if (!trimmed || trimmed === '{}') return undefined;
    const parsed = JSON.parse(trimmed) as unknown;
    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
      throw new Error('自定义请求头必须是 JSON 对象');
    }
    const clean: Record<string, string> = {};
    for (const [k, v] of Object.entries(parsed)) {
      clean[k] = String(v);
    }
    return clean;
  };

  const handleTest = async () => {
    if (!selectedProfile) return;
    let extraHeaders: Record<string, string> | undefined;
    try {
      extraHeaders = parseExtraHeaders();
      setHeadersError(null);
    } catch (err) {
      setHeadersError(err instanceof Error ? err.message : 'JSON 格式错误');
      return;
    }
    setTesting(true);
    setTestResult(null);
    try {
      const res = await window.zconsole.testModelConnection({
        ...selectedProfile,
        extraHeaders,
      });
      setTestResult(res);
    } finally {
      setTesting(false);
    }
  };

  const handleSave = async () => {
    let extraHeaders: Record<string, string> | undefined;
    try {
      extraHeaders = parseExtraHeaders();
      setHeadersError(null);
    } catch (err) {
      setHeadersError(err instanceof Error ? err.message : 'JSON 格式错误');
      return;
    }

    const finalDraft: AppConfig = {
      ...draft,
      profiles: draft.profiles.map((p) =>
        p.id === selectedProfile?.id ? { ...p, extraHeaders } : p,
      ),
    };

    setSaving(true);
    try {
      await onSave(finalDraft);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[640px] w-full max-w-4xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-4">
            <h2 className="text-[15px] font-semibold">模型与偏好设置</h2>
            <div className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5 text-[12px]">
              <button
                type="button"
                onClick={() => setTab('models')}
                className={`rounded-md px-3 py-1 font-medium ${
                  tab === 'models'
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                模型接口配置
              </button>
              <button
                type="button"
                onClick={() => setTab('general')}
                className={`rounded-md px-3 py-1 font-medium ${
                  tab === 'general'
                    ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs'
                    : 'text-[var(--text-muted)]'
                }`}
              >
                通用偏好
              </button>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {/* Body */}
        {tab === 'models' ? (
          <div className="flex min-h-0 flex-1">
            {/* Profile List */}
            <div className="flex w-60 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-3">
              <button
                type="button"
                onClick={handleAddProfile}
                className="mb-2.5 flex items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] py-1.5 text-[12.5px] font-medium hover:bg-[var(--bg-hover)]"
              >
                <Plus className="h-3.5 w-3.5 text-blue-400" />
                新增模型配置
              </button>

              <div className="flex-1 space-y-1 overflow-y-auto">
                {draft.profiles.map((p) => {
                  const selected = p.id === selectedProfile?.id;
                  const isDefault = p.id === draft.activeProfileId;
                  return (
                    <div
                      key={p.id}
                      onClick={() => setSelectedProfileId(p.id)}
                      className={`group flex cursor-pointer items-center justify-between rounded-lg px-2.5 py-2 transition-colors ${
                        selected
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate text-[12.5px] font-medium">
                            {p.name}
                          </span>
                          {isDefault && (
                            <span className="shrink-0 rounded bg-blue-500/20 px-1 py-0.2 text-[9.5px] text-blue-300">
                              默认
                            </span>
                          )}
                        </div>
                        <div className="truncate font-mono text-[10.5px] text-[var(--text-muted)]">
                          {p.model}
                        </div>
                      </div>
                      {draft.profiles.length > 1 && (
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleDeleteProfile(p.id);
                          }}
                          className="hidden rounded p-1 text-[var(--text-muted)] hover:text-rose-400 group-hover:block"
                          title="删除"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>

            {/* Profile Form */}
            {selectedProfile && (
              <div className="flex-1 space-y-4 overflow-y-auto p-5 text-[13px]">
                <div className="flex items-center justify-between">
                  <div>
                    <h3 className="text-[14px] font-semibold">
                      OpenAI 兼容接口配置
                    </h3>
                    <p className="text-[11.5px] text-[var(--text-muted)]">
                      支持 OpenAI、DeepSeek、OpenRouter、NewAPI/OneAPI、本地 Ollama / vLLM 等
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() =>
                      setDraft((prev) => ({
                        ...prev,
                        activeProfileId: selectedProfile.id,
                      }))
                    }
                    disabled={draft.activeProfileId === selectedProfile.id}
                    className="rounded-lg border border-blue-500/40 bg-blue-500/15 px-3 py-1 text-[12px] font-medium text-blue-300 disabled:opacity-45"
                  >
                    {draft.activeProfileId === selectedProfile.id
                      ? '当前默认配置'
                      : '设为默认配置'}
                  </button>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                      配置名称
                    </label>
                    <input
                      type="text"
                      value={selectedProfile.name}
                      onChange={(e) =>
                        updateSelectedProfile({ name: e.target.value })
                      }
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[13px] focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                      Model ID
                    </label>
                    <input
                      type="text"
                      value={selectedProfile.model}
                      onChange={(e) =>
                        updateSelectedProfile({ model: e.target.value })
                      }
                      placeholder="例如 gpt-4o / claude-sonnet-4 / qwen2.5-vl"
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[12.5px] focus:border-blue-500 focus:outline-none"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                    Base URL（自定义模型地址）
                  </label>
                  <input
                    type="text"
                    value={selectedProfile.baseUrl}
                    onChange={(e) =>
                      updateSelectedProfile({ baseUrl: e.target.value })
                    }
                    placeholder="https://api.openai.com/v1"
                    className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[12.5px] focus:border-blue-500 focus:outline-none"
                  />
                  <div className="mt-1 text-[11px] text-[var(--text-muted)]">
                    系统会自动拼接 <code className="font-mono">/chat/completions</code>（如已包含也会自动规范化）
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                    API Key
                  </label>
                  <div className="relative">
                    <input
                      type={showKey ? 'text' : 'password'}
                      value={selectedProfile.apiKey}
                      onChange={(e) =>
                        updateSelectedProfile({ apiKey: e.target.value })
                      }
                      placeholder="sk-..."
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] py-1.5 pl-3 pr-9 font-mono text-[12.5px] focus:border-blue-500 focus:outline-none"
                    />
                    <button
                      type="button"
                      onClick={() => setShowKey((v) => !v)}
                      className="absolute right-2 top-1/2 -translate-y-1/2 text-[var(--text-muted)] hover:text-[var(--text-primary)]"
                    >
                      {showKey ? (
                        <EyeOff className="h-4 w-4" />
                      ) : (
                        <Eye className="h-4 w-4" />
                      )}
                    </button>
                  </div>
                </div>

                {/* Test Connection Row */}
                <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-sidebar)] p-3">
                  <div className="flex items-center justify-between gap-3">
                    <div className="text-[12px] text-[var(--text-secondary)]">
                      验证自定义地址、API Key 及可用模型列表
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleTest()}
                      disabled={testing}
                      className="flex items-center gap-1.5 rounded-lg bg-blue-600 px-3 py-1.5 text-[12px] font-medium text-white hover:bg-blue-500 disabled:opacity-50"
                    >
                      {testing ? (
                        <Loader2 className="h-3.5 w-3.5 animate-spin" />
                      ) : (
                        <Plug className="h-3.5 w-3.5" />
                      )}
                      测试连通性
                    </button>
                  </div>

                  {testResult && (
                    <div className="mt-2.5 space-y-2 border-t border-[var(--border-subtle)] pt-2.5">
                      <div
                        className={`flex items-start gap-2 text-[12px] ${
                          testResult.ok ? 'text-emerald-400' : 'text-rose-400'
                        }`}
                      >
                        {testResult.ok ? (
                          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />
                        ) : (
                          <XCircle className="mt-0.5 h-4 w-4 shrink-0" />
                        )}
                        <span>{testResult.message}</span>
                      </div>

                      {testResult.availableModels &&
                        testResult.availableModels.length > 0 && (
                          <div>
                            <div className="mb-1 text-[11px] text-[var(--text-muted)]">
                              点击快速选用返回的模型 ID：
                            </div>
                            <div className="flex max-h-24 flex-wrap gap-1 overflow-y-auto">
                              {testResult.availableModels
                                .slice(0, 40)
                                .map((mid) => (
                                  <button
                                    key={mid}
                                    type="button"
                                    onClick={() =>
                                      updateSelectedProfile({ model: mid })
                                    }
                                    className={`rounded px-1.5 py-0.5 font-mono text-[10.5px] ${
                                      selectedProfile.model === mid
                                        ? 'bg-blue-600 text-white'
                                        : 'bg-[var(--bg-elevated)] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                                    }`}
                                  >
                                    {mid}
                                  </button>
                                ))}
                            </div>
                          </div>
                        )}
                    </div>
                  )}
                </div>

                {/* Capabilities & Parameters */}
                <div className="grid grid-cols-2 gap-3">
                  <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                    <div>
                      <div className="text-[12.5px] font-medium">支持图片 / 截图 (Vision)</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        发送 base64 image_url 块
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={selectedProfile.supportsVision}
                      onChange={(e) =>
                        updateSelectedProfile({ supportsVision: e.target.checked })
                      }
                      className="h-4 w-4 accent-blue-500"
                    />
                  </label>

                  <label className="flex cursor-pointer items-center justify-between rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)] px-3 py-2">
                    <div>
                      <div className="text-[12.5px] font-medium">支持工具调用 (Tools)</div>
                      <div className="text-[11px] text-[var(--text-muted)]">
                        启用读写文件与终端命令能力
                      </div>
                    </div>
                    <input
                      type="checkbox"
                      checked={selectedProfile.supportsTools}
                      onChange={(e) =>
                        updateSelectedProfile({ supportsTools: e.target.checked })
                      }
                      className="h-4 w-4 accent-blue-500"
                    />
                  </label>
                </div>

                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                      Temperature ({selectedProfile.temperature})
                    </label>
                    <input
                      type="range"
                      min={0}
                      max={1.5}
                      step={0.1}
                      value={selectedProfile.temperature}
                      onChange={(e) =>
                        updateSelectedProfile({
                          temperature: Number(e.target.value),
                        })
                      }
                      className="w-full accent-blue-500"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                      Max Tokens
                    </label>
                    <input
                      type="number"
                      min={256}
                      max={128000}
                      step={256}
                      value={selectedProfile.maxTokens}
                      onChange={(e) =>
                        updateSelectedProfile({
                          maxTokens: Number(e.target.value) || 4096,
                        })
                      }
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1 font-mono text-[12.5px]"
                    />
                  </div>
                </div>

                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                    附加 System Prompt（可选）
                  </label>
                  <textarea
                    rows={2}
                    value={selectedProfile.systemPrompt || ''}
                    onChange={(e) =>
                      updateSelectedProfile({ systemPrompt: e.target.value })
                    }
                    placeholder="例如：优先用中文回答，修改代码时保持现有代码风格…"
                    className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12.5px] focus:border-blue-500 focus:outline-none"
                  />
                </div>

                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                    自定义 HTTP Headers (JSON，可选)
                  </label>
                  <textarea
                    rows={2}
                    value={headersJson}
                    onChange={(e) => setHeadersJson(e.target.value)}
                    className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[12px] focus:border-blue-500 focus:outline-none"
                  />
                  {headersError && (
                    <div className="mt-1 text-[11px] text-rose-400">
                      {headersError}
                    </div>
                  )}
                </div>
              </div>
            )}
          </div>
        ) : (
          <div className="flex-1 space-y-5 overflow-y-auto p-6 text-[13px]">
            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <div>
                <div className="font-medium">界面主题</div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  切换深色 / 浅色外观
                </div>
              </div>
              <div className="flex rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5">
                <button
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, theme: 'dark' }))}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-[12px] ${
                    draft.theme === 'dark'
                      ? 'bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <Moon className="h-3.5 w-3.5" />
                  深色
                </button>
                <button
                  type="button"
                  onClick={() => setDraft((d) => ({ ...d, theme: 'light' }))}
                  className={`flex items-center gap-1.5 rounded-md px-3 py-1 text-[12px] ${
                    draft.theme === 'light'
                      ? 'bg-[var(--bg-elevated)] font-medium text-[var(--text-primary)]'
                      : 'text-[var(--text-muted)]'
                  }`}
                >
                  <Sun className="h-3.5 w-3.5" />
                  浅色
                </button>
              </div>
            </div>

            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <div>
                <div className="font-medium">新建会话默认执行模式</div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  控制 Agent 对本地文件修改与终端命令的审批策略
                </div>
              </div>
              <select
                value={draft.defaultPermissionMode}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    defaultPermissionMode: e.target.value as PermissionMode,
                  }))
                }
                className="rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-1.5 text-[12.5px]"
              >
                <option value="ask">询问审批（推荐）</option>
                <option value="auto">自动执行 Agent</option>
                <option value="chat">仅多模态对话</option>
              </select>
            </div>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <div>
                <div className="font-medium">保持粘贴截图原始清晰度</div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  开启后不压缩 Retina 报错截图，确保终端/VS Code 小号字体 100% 清晰可读
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.preserveOriginalImageResolution}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    preserveOriginalImageResolution: e.target.checked,
                  }))
                }
                className="h-4 w-4 accent-blue-500"
              />
            </label>

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <div>
                <div className="font-medium">自动发现常见本地 Skill 目录</div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  自动扫描 ~/.agents/skills、~/.claude/skills、~/.opencode/skills、~/.pi/skills 及项目内 .agents/skills
                </div>
              </div>
              <input
                type="checkbox"
                checked={draft.autoDetectCommonSkills}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    autoDetectCommonSkills: e.target.checked,
                  }))
                }
                className="h-4 w-4 accent-blue-500"
              />
            </label>

            <div className="flex items-center justify-between rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <div>
                <div className="font-medium">单轮 Agent 最大工具步数</div>
                <div className="text-[12px] text-[var(--text-muted)]">
                  限制连续调用读写/终端工具的最大次数，防止死循环
                </div>
              </div>
              <input
                type="number"
                min={1}
                max={32}
                value={draft.maxAgentSteps}
                onChange={(e) =>
                  setDraft((d) => ({
                    ...d,
                    maxAgentSteps: Math.max(1, Math.min(32, Number(e.target.value) || 16)),
                  }))
                }
                className="w-20 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-center font-mono"
              />
            </div>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-canvas)] p-4">
              <div className="font-medium">本地数据存储目录</div>
              <div className="mt-1 break-all font-mono text-[11.5px] text-[var(--text-muted)]">
                {userDataDir}
              </div>
            </div>
          </div>
        )}

        {/* Footer */}
        <div className="flex items-center justify-end gap-2 border-t border-[var(--border-subtle)] px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg border border-[var(--border-strong)] px-4 py-1.5 text-[12.5px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
          >
            取消
          </button>
          <button
            type="button"
            onClick={() => void handleSave()}
            disabled={saving}
            className="rounded-lg bg-blue-600 px-4 py-1.5 text-[12.5px] font-medium text-white hover:bg-blue-500 disabled:opacity-50"
          >
            {saving ? '保存中…' : '保存配置'}
          </button>
        </div>
      </div>
    </div>
  );
}
