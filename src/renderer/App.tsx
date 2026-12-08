import { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  FolderOpen,
  PanelLeft,
  PanelRight,
  Settings,
} from 'lucide-react';
import type {
  AgentEvent,
  AppConfig,
  ApprovalDecision,
  ChatMessage,
  Conversation,
  ConversationMeta,
  FileAttachment,
  ImageAttachment,
  LocalSkill,
  PermissionMode,
} from '@shared/types';
import { Composer } from './components/Composer';
import { ImageLightbox } from './components/ImageLightbox';
import { InspectorPanel } from './components/InspectorPanel';
import { MessageList } from './components/MessageList';
import { SettingsModal } from './components/SettingsModal';
import { Sidebar } from './components/Sidebar';
import { SkillsModal } from './components/SkillsModal';
import { WelcomeState } from './components/WelcomeState';

export function App() {
  const [config, setConfig] = useState<AppConfig | null>(null);
  const [appInfo, setAppInfo] = useState<{
    version: string;
    userDataDir: string;
    platform: string;
    homeDir: string;
  }>({ version: '0.1.0', userDataDir: '', platform: 'darwin', homeDir: '' });

  const [conversations, setConversations] = useState<ConversationMeta[]>([]);
  const [activeConv, setActiveConv] = useState<Conversation | null>(null);
  const [skills, setSkills] = useState<LocalSkill[]>([]);
  const [streamingConvId, setStreamingConvId] = useState<string | null>(null);

  // Composer pending attachments
  const [pendingImages, setPendingImages] = useState<ImageAttachment[]>([]);
  const [pendingFiles, setPendingFiles] = useState<FileAttachment[]>([]);
  const [pendingSkillIds, setPendingSkillIds] = useState<string[]>([]);

  // UI chrome state
  const [sidebarOpen, setSidebarOpen] = useState(true);
  const [inspectorOpen, setInspectorOpen] = useState(true);
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [skillsOpen, setSkillsOpen] = useState(false);
  const [lightboxImage, setLightboxImage] = useState<ImageAttachment | null>(
    null,
  );
  const [toast, setToast] = useState<string | null>(null);

  const activeConvIdRef = useRef<string | null>(null);
  activeConvIdRef.current = activeConv?.id ?? null;

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast(null), 2600);
  }, []);

  const refreshSkills = useCallback(async (workspacePath?: string) => {
    const scanned = await window.zconsole.scanSkills(workspacePath);
    setSkills(scanned);
  }, []);

  // Initial bootstrap
  useEffect(() => {
    let mounted = true;
    async function init() {
      const [cfg, info, convList] = await Promise.all([
        window.zconsole.getConfig(),
        window.zconsole.getAppInfo(),
        window.zconsole.listConversations(),
      ]);
      if (!mounted) return;
      setConfig(cfg);
      setAppInfo(info);
      setConversations(convList);

      let initialConv: Conversation | null = null;
      if (convList.length > 0) {
        initialConv = await window.zconsole.getConversation(convList[0].id);
      }
      if (!initialConv) {
        initialConv = await window.zconsole.createConversation({
          workspacePath: cfg.defaultWorkspace,
          modelProfileId: cfg.activeProfileId,
          permissionMode: cfg.defaultPermissionMode,
        });
        const nextList = await window.zconsole.listConversations();
        if (mounted) setConversations(nextList);
      }
      if (!mounted) return;
      setActiveConv(initialConv);
      await refreshSkills(initialConv.workspacePath);
    }
    void init();
    return () => {
      mounted = false;
    };
  }, [refreshSkills]);

  // Sync dark/light theme class on root HTML element
  useEffect(() => {
    if (!config) return;
    document.documentElement.classList.toggle('dark', config.theme === 'dark');
  }, [config?.theme]);

  // Subscribe to real-time Agent streaming events
  useEffect(() => {
    const unsubscribe = window.zconsole.onAgentEvent((event: AgentEvent) => {
      if (event.type === 'assistant_start') {
        setStreamingConvId(event.conversationId);
        if (activeConvIdRef.current === event.conversationId) {
          setActiveConv((prev) => {
            if (!prev || prev.id !== event.conversationId) return prev;
            return {
              ...prev,
              messages: [...prev.messages, event.message],
            };
          });
        }
        return;
      }

      if (event.type === 'text_delta') {
        if (activeConvIdRef.current === event.conversationId) {
          setActiveConv((prev) => {
            if (!prev || prev.id !== event.conversationId) return prev;
            return {
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === event.messageId
                  ? { ...m, content: m.content + event.delta }
                  : m,
              ),
            };
          });
        }
        return;
      }

      if (event.type === 'reasoning_delta') {
        if (activeConvIdRef.current === event.conversationId) {
          setActiveConv((prev) => {
            if (!prev || prev.id !== event.conversationId) return prev;
            return {
              ...prev,
              messages: prev.messages.map((m) =>
                m.id === event.messageId
                  ? { ...m, reasoning: (m.reasoning || '') + event.delta }
                  : m,
              ),
            };
          });
        }
        return;
      }

      if (
        event.type === 'tool_call_update' ||
        event.type === 'approval_required'
      ) {
        if (activeConvIdRef.current === event.conversationId) {
          setActiveConv((prev) => {
            if (!prev || prev.id !== event.conversationId) return prev;
            return {
              ...prev,
              messages: prev.messages.map((m) => {
                if (m.id !== event.messageId) return m;
                const existing = m.toolCalls || [];
                const found = existing.some((t) => t.id === event.toolCall.id);
                return {
                  ...m,
                  toolCalls: found
                    ? existing.map((t) =>
                        t.id === event.toolCall.id ? event.toolCall : t,
                      )
                    : [...existing, event.toolCall],
                };
              }),
            };
          });
        }
        return;
      }

      if (event.type === 'tool_output_delta') {
        if (activeConvIdRef.current === event.conversationId) {
          setActiveConv((prev) => {
            if (!prev || prev.id !== event.conversationId) return prev;
            return {
              ...prev,
              messages: prev.messages.map((m) => {
                if (m.id !== event.messageId) return m;
                return {
                  ...m,
                  toolCalls: (m.toolCalls || []).map((t) =>
                    t.id === event.toolCallId
                      ? { ...t, output: (t.output || '') + event.chunk }
                      : t,
                  ),
                };
              }),
            };
          });
        }
        return;
      }

      if (event.type === 'assistant_done') {
        setStreamingConvId((curr) =>
          curr === event.conversationId ? null : curr,
        );
        setConversations((prev) => {
          const next = prev.filter((c) => c.id !== event.conversationMeta.id);
          next.unshift(event.conversationMeta);
          return next.sort((a, b) => {
            if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
            return b.updatedAt - a.updatedAt;
          });
        });
        if (activeConvIdRef.current === event.conversationId) {
          setActiveConv((prev) => {
            if (!prev || prev.id !== event.conversationId) return prev;
            const exists = prev.messages.some((m) => m.id === event.message.id);
            return {
              ...prev,
              ...event.conversationMeta,
              messages: exists
                ? prev.messages.map((m) =>
                    m.id === event.message.id ? event.message : m,
                  )
                : [...prev.messages, event.message],
            };
          });
        }
        return;
      }

      if (event.type === 'error') {
        showToast(`请求出错：${event.error}`);
      }
    });
    return unsubscribe;
  }, [showToast]);

  const handleNewThread = useCallback(async () => {
    if (!config) return;
    const conv = await window.zconsole.createConversation({
      workspacePath: activeConv?.workspacePath || config.defaultWorkspace,
      modelProfileId: activeConv?.modelProfileId || config.activeProfileId,
      permissionMode: activeConv?.permissionMode || config.defaultPermissionMode,
      activeSkillIds: activeConv?.activeSkillIds || [],
    });
    setActiveConv(conv);
    setPendingImages([]);
    setPendingFiles([]);
    setPendingSkillIds([]);
    const list = await window.zconsole.listConversations();
    setConversations(list);
  }, [activeConv, config]);

  const handleCaptureScreen = useCallback(async () => {
    const captured = await window.zconsole.captureScreenRegion();
    if (captured) {
      setPendingImages((prev) => [...prev, captured]);
      showToast('截屏已贴入输入框');
    }
  }, [showToast]);

  // Global Cmd+V image paste anywhere in the main console window
  useEffect(() => {
    const onGlobalPaste = async (e: ClipboardEvent) => {
      if (settingsOpen || skillsOpen) return;
      const target = e.target as HTMLElement | null;
      // Composer textarea handles its own paste event to avoid double-pasting
      if (target && target.tagName === 'TEXTAREA') return;
      if (target && target.tagName === 'INPUT') return;

      const items = Array.from(e.clipboardData?.items || []);
      const hasImageItem = items.some(
        (it) => it.kind === 'file' && it.type.startsWith('image/'),
      );
      if (hasImageItem) {
        e.preventDefault();
        const nativeImg = await window.zconsole.readClipboardImage();
        if (nativeImg) {
          setPendingImages((prev) => [...prev, nativeImg]);
          showToast('已粘贴剪贴板截图到输入框');
        }
        return;
      }

      const plainText = e.clipboardData?.getData('text/plain');
      if (!plainText) {
        const nativeImg = await window.zconsole.readClipboardImage();
        if (nativeImg) {
          e.preventDefault();
          setPendingImages((prev) => [...prev, nativeImg]);
          showToast('已粘贴剪贴板截图到输入框');
        }
      }
    };
    window.addEventListener('paste', onGlobalPaste);
    return () => window.removeEventListener('paste', onGlobalPaste);
  }, [settingsOpen, skillsOpen, showToast]);

  // Global macOS keyboard shortcuts
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      const mod = e.metaKey || e.ctrlKey;
      if (mod && e.key.toLowerCase() === 'n') {
        e.preventDefault();
        void handleNewThread();
      } else if (mod && e.key === ',') {
        e.preventDefault();
        setSettingsOpen(true);
      } else if (mod && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setSidebarOpen((v) => !v);
      } else if (mod && e.key === '\\') {
        e.preventDefault();
        setInspectorOpen((v) => !v);
      } else if (mod && e.shiftKey && e.key.toLowerCase() === 's') {
        e.preventDefault();
        void handleCaptureScreen();
      } else if (e.key === 'Escape' && streamingConvId && !lightboxImage && !settingsOpen && !skillsOpen) {
        void window.zconsole.abortGeneration(streamingConvId);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [
    handleNewThread,
    handleCaptureScreen,
    streamingConvId,
    lightboxImage,
    settingsOpen,
    skillsOpen,
  ]);

  const handleSelectThread = async (id: string) => {
    const loaded = await window.zconsole.getConversation(id);
    if (!loaded) return;
    setActiveConv(loaded);
    setPendingImages([]);
    setPendingFiles([]);
    setPendingSkillIds([]);
    await refreshSkills(loaded.workspacePath);
  };

  const handleUpdateMeta = async (
    id: string,
    patch: Partial<
      Pick<
        ConversationMeta,
        'title' | 'pinned' | 'workspacePath' | 'modelProfileId' | 'permissionMode' | 'activeSkillIds'
      >
    >,
  ) => {
    const updated = await window.zconsole.updateConversationMeta(id, patch);
    if (!updated) return;
    setConversations((prev) =>
      prev
        .map((c) => (c.id === id ? updated : c))
        .sort((a, b) => {
          if (a.pinned !== b.pinned) return a.pinned ? -1 : 1;
          return b.updatedAt - a.updatedAt;
        }),
    );
    if (activeConv?.id === id) {
      setActiveConv((prev) => (prev ? { ...prev, ...updated } : prev));
    }
  };

  const handleDeleteThread = async (id: string) => {
    await window.zconsole.deleteConversation(id);
    const list = await window.zconsole.listConversations();
    setConversations(list);
    if (activeConv?.id === id) {
      if (list.length > 0) {
        const next = await window.zconsole.getConversation(list[0].id);
        setActiveConv(next);
      } else {
        await handleNewThread();
      }
    }
  };

  const handlePickWorkspace = async () => {
    const dir = await window.zconsole.pickDirectory('选择项目工作区目录');
    if (!dir || !activeConv) return;
    await handleUpdateMeta(activeConv.id, { workspacePath: dir });
    await refreshSkills(dir);
    showToast(`已切换工作区：${dir.split('/').filter(Boolean).pop()}`);
  };

  const handleToggleSkill = async (skillId: string) => {
    if (!activeConv) return;
    const exists = activeConv.activeSkillIds.includes(skillId);
    const next = exists
      ? activeConv.activeSkillIds.filter((s) => s !== skillId)
      : [...activeConv.activeSkillIds, skillId];
    await handleUpdateMeta(activeConv.id, { activeSkillIds: next });
  };

  const handleSend = async (text: string) => {
    if (!activeConv || !config) return;
    const profile =
      config.profiles.find((p) => p.id === activeConv.modelProfileId) ||
      config.profiles[0];
    if (!profile.baseUrl.trim()) {
      setSettingsOpen(true);
      showToast('请先配置模型 API 地址');
      return;
    }

    const imagesToSend = [...pendingImages];
    const filesToSend = [...pendingFiles];
    const skillIdsToSend = [...pendingSkillIds];

    // Optimistic local append for instant feel
    const optimisticUserMsg: ChatMessage = {
      id: `local_${Date.now()}`,
      role: 'user',
      content: text,
      images: imagesToSend,
      files: filesToSend,
      skillIds: skillIdsToSend,
      createdAt: Date.now(),
    };

    setActiveConv((prev) =>
      prev
        ? {
            ...prev,
            messages: [...prev.messages, optimisticUserMsg],
          }
        : prev,
    );
    setPendingImages([]);
    setPendingFiles([]);
    setPendingSkillIds([]);

    await window.zconsole.sendMessage({
      conversationId: activeConv.id,
      content: text,
      images: imagesToSend,
      files: filesToSend,
      skillIds: skillIdsToSend,
      modelProfileId: activeConv.modelProfileId,
      permissionMode: activeConv.permissionMode,
    });
  };

  const handleToolApproval = (
    toolCallId: string,
    decision: ApprovalDecision['decision'],
  ) => {
    if (!activeConv) return;
    void window.zconsole.respondToolApproval({
      conversationId: activeConv.id,
      toolCallId,
      decision,
    });
  };

  const handleExportMarkdown = async () => {
    if (!activeConv) return;
    const res = await window.zconsole.exportConversationMarkdown(activeConv.id);
    if (res.savedPath) {
      showToast(`已导出 Markdown：${res.savedPath.split('/').pop()}`);
    }
  };

  const handleSaveConfig = async (nextCfg: AppConfig) => {
    const saved = await window.zconsole.saveConfig(nextCfg);
    setConfig(saved);
    if (activeConv) {
      await refreshSkills(activeConv.workspacePath);
    }
    showToast('配置已保存到本地');
  };

  if (!config || !activeConv) {
    return (
      <div className="flex h-full items-center justify-center bg-[var(--bg-canvas)] text-[var(--text-muted)]">
        正在启动 z-console…
      </div>
    );
  }

  const activeProfile =
    config.profiles.find((p) => p.id === activeConv.modelProfileId) ||
    config.profiles[0];
  const isCurrentStreaming = streamingConvId === activeConv.id;

  return (
    <div className="flex h-full w-full overflow-hidden bg-[var(--bg-canvas)] text-[var(--text-primary)]">
      {/* Left Sidebar */}
      {sidebarOpen && (
        <Sidebar
          conversations={conversations}
          activeConversationId={activeConv.id}
          workspacePath={activeConv.workspacePath}
          homeDir={appInfo.homeDir}
          activeProfile={activeProfile}
          skillCount={skills.length}
          onNewThread={() => void handleNewThread()}
          onSelectThread={(id) => void handleSelectThread(id)}
          onRenameThread={(id, title) => void handleUpdateMeta(id, { title })}
          onTogglePin={(id, pinned) => void handleUpdateMeta(id, { pinned })}
          onDeleteThread={(id) => void handleDeleteThread(id)}
          onPickWorkspace={() => void handlePickWorkspace()}
          onOpenSkills={() => setSkillsOpen(true)}
          onOpenSettings={() => setSettingsOpen(true)}
        />
      )}

      {/* Main Console Column */}
      <main className="flex min-w-0 flex-1 flex-col">
        {/* Top Draggable macOS Header Bar */}
        <header className="app-drag flex h-12 shrink-0 items-center justify-between border-b border-[var(--border-subtle)] px-4">
          <div
            className={`app-no-drag flex min-w-0 items-center gap-2 ${
              !sidebarOpen ? 'pl-16' : ''
            }`}
          >
            <button
              type="button"
              onClick={() => setSidebarOpen((v) => !v)}
              className="rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              title="切换左侧历史栏 (⌘B)"
            >
              <PanelLeft className="h-4 w-4" />
            </button>
            <span className="truncate text-[13.5px] font-semibold">
              {activeConv.title}
            </span>
            <button
              type="button"
              onClick={() => void handlePickWorkspace()}
              className="hidden items-center gap-1 rounded-md bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] md:inline-flex"
              title={activeConv.workspacePath}
            >
              <FolderOpen className="h-3 w-3 text-amber-400" />
              <span className="max-w-[180px] truncate">
                {activeConv.workspacePath.split('/').filter(Boolean).pop() || '/'}
              </span>
            </button>
          </div>

          <div className="app-no-drag flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => void handleCaptureScreen()}
              className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[12px] text-[var(--text-secondary)] transition-colors hover:border-blue-500/40 hover:text-[var(--text-primary)]"
              title="快速区域截屏贴入对话 (⌘⇧S)"
            >
              <Camera className="h-3.5 w-3.5 text-blue-400" />
              <span className="hidden sm:inline">截屏报错</span>
            </button>

            <button
              type="button"
              onClick={() => setSettingsOpen(true)}
              className="rounded-lg p-1.5 text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
              title="模型地址与设置 (⌘,)"
            >
              <Settings className="h-4 w-4" />
            </button>

            <button
              type="button"
              onClick={() => setInspectorOpen((v) => !v)}
              className={`rounded-lg p-1.5 transition-colors hover:bg-[var(--bg-hover)] ${
                inspectorOpen
                  ? 'text-blue-400'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
              title="切换右侧 Skills/文件面板 (⌘\)"
            >
              <PanelRight className="h-4 w-4" />
            </button>
          </div>
        </header>

        {/* Message Area or Welcome Screen */}
        {activeConv.messages.length === 0 ? (
          <WelcomeState
            workspacePath={activeConv.workspacePath}
            homeDir={appInfo.homeDir}
            activeProfile={activeProfile}
            skillCount={skills.length}
            onCaptureScreen={() => void handleCaptureScreen()}
            onPickWorkspace={() => void handlePickWorkspace()}
            onOpenSkills={() => setSkillsOpen(true)}
            onOpenSettings={() => setSettingsOpen(true)}
            onQuickPrompt={(p) => void handleSend(p)}
          />
        ) : (
          <MessageList
            messages={activeConv.messages}
            skills={skills}
            isStreaming={isCurrentStreaming}
            onImageClick={setLightboxImage}
            onToolApproval={handleToolApproval}
          />
        )}

        {/* Codex-Style Floating Composer */}
        <Composer
          workspacePath={activeConv.workspacePath}
          profiles={config.profiles}
          activeProfileId={activeConv.modelProfileId}
          permissionMode={activeConv.permissionMode}
          skills={skills}
          pinnedSkillIds={activeConv.activeSkillIds}
          preserveOriginalImageResolution={
            config.preserveOriginalImageResolution
          }
          isStreaming={isCurrentStreaming}
          pendingImages={pendingImages}
          pendingFiles={pendingFiles}
          pendingSkillIds={pendingSkillIds}
          onAddImages={(imgs) => setPendingImages((prev) => [...prev, ...imgs])}
          onRemoveImage={(id) =>
            setPendingImages((prev) => prev.filter((i) => i.id !== id))
          }
          onAddFile={(file) =>
            setPendingFiles((prev) =>
              prev.some((f) => f.path === file.path) ? prev : [...prev, file],
            )
          }
          onRemoveFile={(id) =>
            setPendingFiles((prev) => prev.filter((f) => f.id !== id))
          }
          onAddSkillId={(sid) =>
            setPendingSkillIds((prev) =>
              prev.includes(sid) ? prev : [...prev, sid],
            )
          }
          onRemoveSkillId={(sid) =>
            setPendingSkillIds((prev) => prev.filter((s) => s !== sid))
          }
          onChangeProfile={(profileId) =>
            void handleUpdateMeta(activeConv.id, { modelProfileId: profileId })
          }
          onChangePermissionMode={(mode: PermissionMode) =>
            void handleUpdateMeta(activeConv.id, { permissionMode: mode })
          }
          onImageClick={setLightboxImage}
          onSend={(t) => void handleSend(t)}
          onAbort={() => void window.zconsole.abortGeneration(activeConv.id)}
          onCaptureScreen={() => void handleCaptureScreen()}
        />
      </main>

      {/* Right Inspector Drawer */}
      {inspectorOpen && (
        <InspectorPanel
          workspacePath={activeConv.workspacePath}
          conversation={activeConv}
          skills={skills}
          activeSkillIds={activeConv.activeSkillIds}
          userDataDir={appInfo.userDataDir}
          onAttachFile={(file) => {
            setPendingFiles((prev) =>
              prev.some((f) => f.path === file.path) ? prev : [...prev, file],
            );
            showToast(`已引用文件 @${file.name}`);
          }}
          onToggleSkill={(sid) => void handleToggleSkill(sid)}
          onRefreshSkills={() => void refreshSkills(activeConv.workspacePath)}
          onOpenSkillsManager={() => setSkillsOpen(true)}
          onExportMarkdown={() => void handleExportMarkdown()}
        />
      )}

      {/* Modals */}
      <SettingsModal
        open={settingsOpen}
        config={config}
        userDataDir={appInfo.userDataDir}
        onClose={() => setSettingsOpen(false)}
        onSave={handleSaveConfig}
      />

      <SkillsModal
        open={skillsOpen}
        config={config}
        skills={skills}
        homeDir={appInfo.homeDir}
        onClose={() => setSkillsOpen(false)}
        onSaveConfig={handleSaveConfig}
        onRefreshSkills={() => refreshSkills(activeConv.workspacePath)}
      />

      <ImageLightbox
        image={lightboxImage}
        onClose={() => setLightboxImage(null)}
      />

      {/* Subtle macOS Floating Toast */}
      {toast && (
        <div className="pointer-events-none fixed bottom-24 left-1/2 z-50 -translate-x-1/2 rounded-full border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-4 py-1.5 text-[12.5px] font-medium text-[var(--text-primary)] shadow-2xl">
          {toast}
        </div>
      )}
    </div>
  );
}
