import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowUp,
  AtSign,
  BookOpen,
  Camera,
  FileText,
  ImagePlus,
  MessageSquare,
  Shield,
  Slash,
  Square,
  X,
  Zap,
} from 'lucide-react';
import type {
  FileAttachment,
  ImageAttachment,
  LocalSkill,
  ModelProfile,
  PermissionMode,
} from '@shared/types';
import { formatBytes } from '@shared/utils';
import { fileToImagePayload, getAttachmentSrc } from '@renderer/lib/media';

interface ComposerProps {
  workspacePath: string;
  profiles: ModelProfile[];
  activeProfileId: string;
  permissionMode: PermissionMode;
  skills: LocalSkill[];
  pinnedSkillIds: string[];
  preserveOriginalImageResolution: boolean;
  isStreaming: boolean;
  pendingImages: ImageAttachment[];
  pendingFiles: FileAttachment[];
  pendingSkillIds: string[];
  onAddImages: (images: ImageAttachment[]) => void;
  onRemoveImage: (id: string) => void;
  onAddFile: (file: FileAttachment) => void;
  onRemoveFile: (id: string) => void;
  onAddSkillId: (skillId: string) => void;
  onRemoveSkillId: (skillId: string) => void;
  onChangeProfile: (profileId: string) => void;
  onChangePermissionMode: (mode: PermissionMode) => void;
  onImageClick: (image: ImageAttachment) => void;
  onSend: (text: string) => void;
  onAbort: () => void;
  onCaptureScreen: () => void;
}

type PopupMode = 'none' | 'skill' | 'file';

export function Composer({
  workspacePath,
  profiles,
  activeProfileId,
  permissionMode,
  skills,
  pinnedSkillIds,
  preserveOriginalImageResolution,
  isStreaming,
  pendingImages,
  pendingFiles,
  pendingSkillIds,
  onAddImages,
  onRemoveImage,
  onAddFile,
  onRemoveFile,
  onAddSkillId,
  onRemoveSkillId,
  onChangeProfile,
  onChangePermissionMode,
  onImageClick,
  onSend,
  onAbort,
  onCaptureScreen,
}: ComposerProps) {
  const [text, setText] = useState('');
  const [isDragOver, setIsDragOver] = useState(false);
  const [popupMode, setPopupMode] = useState<PopupMode>('none');
  const [popupQuery, setPopupQuery] = useState('');
  const [popupIndex, setPopupIndex] = useState(0);
  const [fileCandidates, setFileCandidates] = useState<FileAttachment[]>([]);
  const [pasteNotice, setPasteNotice] = useState<string | null>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  const activeProfile =
    profiles.find((p) => p.id === activeProfileId) || profiles[0];

  const skillMap = useMemo(
    () => new Map(skills.map((s) => [s.id, s])),
    [skills],
  );

  // Auto-resize textarea
  useEffect(() => {
    const el = textareaRef.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${Math.min(220, Math.max(44, el.scrollHeight))}px`;
  }, [text]);

  // Detect `/` skill trigger or `@` file trigger at end of caret
  const detectTrigger = (value: string, caret: number) => {
    const before = value.slice(0, caret);
    const skillMatch = /(?:^|\s)\/([^\s]*)$/.exec(before);
    if (skillMatch) {
      setPopupMode('skill');
      setPopupQuery(skillMatch[1]);
      setPopupIndex(0);
      return;
    }
    const fileMatch = /(?:^|\s)@([^\s]*)$/.exec(before);
    if (fileMatch) {
      setPopupMode('file');
      setPopupQuery(fileMatch[1]);
      setPopupIndex(0);
      return;
    }
    setPopupMode('none');
  };

  // Query workspace files when `@` popup is open
  useEffect(() => {
    if (popupMode !== 'file' || !workspacePath) return;
    let active = true;
    const timer = setTimeout(() => {
      void window.zconsole
        .searchWorkspaceFiles(workspacePath, popupQuery)
        .then((res) => {
          if (active) setFileCandidates(res.slice(0, 12));
        });
    }, 80);
    return () => {
      active = false;
      clearTimeout(timer);
    };
  }, [popupMode, popupQuery, workspacePath]);

  const skillCandidates = useMemo(() => {
    if (popupMode !== 'skill') return [];
    const q = popupQuery.trim().toLowerCase();
    return skills
      .filter(
        (s) =>
          !q ||
          s.name.toLowerCase().includes(q) ||
          s.description.toLowerCase().includes(q),
      )
      .slice(0, 10);
  }, [popupMode, popupQuery, skills]);

  const showNotice = (msg: string) => {
    setPasteNotice(msg);
    setTimeout(() => setPasteNotice(null), 2000);
  };

  const ingestImageBlobs = async (blobs: Array<File | Blob>) => {
    const saved: ImageAttachment[] = [];
    for (const blob of blobs) {
      try {
        const payload = await fileToImagePayload(blob, {
          preserveOriginal: preserveOriginalImageResolution,
        });
        const attachment = await window.zconsole.saveImageFromBase64(payload);
        saved.push(attachment);
      } catch {
        // ignore invalid image
      }
    }
    if (saved.length > 0) {
      onAddImages(saved);
      showNotice(`已粘贴 ${saved.length} 张截图`);
    }
  };

  const handlePaste = async (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const items = Array.from(e.clipboardData?.items || []);
    const imageFiles: File[] = [];
    for (const item of items) {
      if (item.kind === 'file' && item.type.startsWith('image/')) {
        const file = item.getAsFile();
        if (file) imageFiles.push(file);
      }
    }

    if (imageFiles.length > 0) {
      e.preventDefault();
      await ingestImageBlobs(imageFiles);
      return;
    }

    // Fallback to Electron native clipboard (handles macOS screenshots when DOM clipboardData is empty)
    const plainText = e.clipboardData?.getData('text/plain');
    if (!plainText) {
      const nativeImg = await window.zconsole.readClipboardImage();
      if (nativeImg) {
        e.preventDefault();
        onAddImages([nativeImg]);
        showNotice('已从剪贴板贴入截图');
      }
    }
  };

  const handleDrop = async (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragOver(false);
    const files = Array.from(e.dataTransfer?.files || []);
    const imgs = files.filter((f) => f.type.startsWith('image/'));
    if (imgs.length > 0) {
      await ingestImageBlobs(imgs);
    }
  };

  const handlePickImages = async () => {
    const imgs = await window.zconsole.pickImageFiles();
    if (imgs.length > 0) {
      onAddImages(imgs);
    }
  };

  const stripCurrentTrigger = () => {
    const el = textareaRef.current;
    const caret = el?.selectionStart ?? text.length;
    const before = text.slice(0, caret);
    const after = text.slice(caret);
    const replaced = before.replace(/(^|\s)[/@][^\s]*$/, '$1');
    setText(replaced + after);
    setPopupMode('none');
  };

  const selectPopupItem = (index: number) => {
    if (popupMode === 'skill') {
      const target = skillCandidates[index];
      if (target) {
        onAddSkillId(target.id);
        stripCurrentTrigger();
      }
    } else if (popupMode === 'file') {
      const target = fileCandidates[index];
      if (target) {
        onAddFile(target);
        stripCurrentTrigger();
      }
    }
    textareaRef.current?.focus();
  };

  const triggerSend = () => {
    if (isStreaming) return;
    const trimmed = text.trim();
    if (!trimmed && pendingImages.length === 0 && pendingFiles.length === 0) {
      return;
    }
    onSend(trimmed);
    setText('');
    setPopupMode('none');
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (popupMode !== 'none') {
      const listLen =
        popupMode === 'skill' ? skillCandidates.length : fileCandidates.length;
      if (e.key === 'ArrowDown') {
        e.preventDefault();
        if (listLen > 0) setPopupIndex((i) => (i + 1) % listLen);
        return;
      }
      if (e.key === 'ArrowUp') {
        e.preventDefault();
        if (listLen > 0) setPopupIndex((i) => (i - 1 + listLen) % listLen);
        return;
      }
      if (e.key === 'Enter' || e.key === 'Tab') {
        if (listLen > 0) {
          e.preventDefault();
          selectPopupItem(popupIndex);
          return;
        }
      }
      if (e.key === 'Escape') {
        e.preventDefault();
        setPopupMode('none');
        return;
      }
    }

    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault();
      triggerSend();
    }
  };

  const hasAttachments =
    pendingImages.length > 0 ||
    pendingFiles.length > 0 ||
    pendingSkillIds.length > 0 ||
    pinnedSkillIds.length > 0;

  return (
    <div className="shrink-0 px-6 pb-5 pt-2">
      <div className="relative mx-auto max-w-3xl">
        {/* Slash / @ Autocomplete Popup */}
        {popupMode !== 'none' && (
          <div className="absolute bottom-full left-0 right-0 z-30 mb-2 overflow-hidden rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-2xl">
            <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-3 py-1.5 text-[11px] text-[var(--text-muted)]">
              <span>
                {popupMode === 'skill'
                  ? '本地 Skills（↑↓ 选择，Enter 插入）'
                  : '工作区文件（↑↓ 选择，Enter 附加）'}
              </span>
              <button
                type="button"
                onClick={() => setPopupMode('none')}
                className="hover:text-[var(--text-primary)]"
              >
                Esc
              </button>
            </div>
            <div className="max-h-56 overflow-y-auto p-1">
              {popupMode === 'skill' ? (
                skillCandidates.length === 0 ? (
                  <div className="px-3 py-4 text-center text-[12px] text-[var(--text-muted)]">
                    未找到匹配的本地 Skill
                  </div>
                ) : (
                  skillCandidates.map((skill, i) => (
                    <button
                      key={skill.id}
                      type="button"
                      onClick={() => selectPopupItem(i)}
                      className={`flex w-full items-start gap-2.5 rounded-lg px-2.5 py-2 text-left transition-colors ${
                        i === popupIndex
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'hover:bg-[var(--bg-hover)]'
                      }`}
                    >
                      <BookOpen className="mt-0.5 h-3.5 w-3.5 shrink-0 text-violet-400" />
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-2">
                          <span className="font-mono text-[12px] font-medium">
                            /{skill.name}
                          </span>
                          <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.2 text-[10px] text-[var(--text-muted)]">
                            {skill.source}
                          </span>
                        </div>
                        <div className="truncate text-[11.5px] text-[var(--text-muted)]">
                          {skill.description}
                        </div>
                      </div>
                    </button>
                  ))
                )
              ) : fileCandidates.length === 0 ? (
                <div className="px-3 py-4 text-center text-[12px] text-[var(--text-muted)]">
                  未找到匹配的工作区文件
                </div>
              ) : (
                fileCandidates.map((file, i) => (
                  <button
                    key={file.id}
                    type="button"
                    onClick={() => selectPopupItem(i)}
                    className={`flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-left transition-colors ${
                      i === popupIndex
                        ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <FileText className="h-3.5 w-3.5 shrink-0 text-blue-400" />
                    <span className="min-w-0 flex-1 truncate font-mono text-[12px]">
                      {file.relativePath}
                    </span>
                    <span className="text-[11px] text-[var(--text-muted)]">
                      {formatBytes(file.size)}
                    </span>
                  </button>
                ))
              )}
            </div>
          </div>
        )}

        {/* Composer Card */}
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragOver(true);
          }}
          onDragLeave={() => setIsDragOver(false)}
          onDrop={(e) => void handleDrop(e)}
          className={`relative rounded-2xl border bg-[var(--bg-elevated)] shadow-lg transition-all ${
            isDragOver
              ? 'border-blue-500 ring-2 ring-blue-500/30'
              : 'border-[var(--border-strong)] focus-within:border-blue-500/60'
          }`}
        >
          {isDragOver && (
            <div className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center rounded-2xl bg-blue-500/15 backdrop-blur-[2px]">
              <div className="rounded-xl border border-blue-400/50 bg-[var(--bg-elevated)] px-4 py-2 text-[13px] font-medium text-blue-300 shadow-lg">
                松开以附加错误截图
              </div>
            </div>
          )}

          {/* Attachments Preview Bar */}
          {hasAttachments && (
            <div className="flex flex-wrap items-center gap-2 border-b border-[var(--border-subtle)] px-3.5 py-2.5">
              {pendingImages.map((img) => (
                <div
                  key={img.id}
                  className="group relative flex items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-1 pr-6"
                >
                  <button
                    type="button"
                    onClick={() => onImageClick(img)}
                    className="h-11 w-11 shrink-0 overflow-hidden rounded-md bg-black/30"
                    title="点击放大查看"
                  >
                    <img
                      src={getAttachmentSrc(img)}
                      alt={img.name}
                      className="h-full w-full object-cover"
                    />
                  </button>
                  <div className="max-w-[130px]">
                    <div className="truncate text-[11.5px] font-medium text-[var(--text-primary)]">
                      {img.name}
                    </div>
                    <div className="font-mono text-[10px] text-[var(--text-muted)]">
                      {img.width && img.height
                        ? `${img.width}×${img.height}`
                        : formatBytes(img.size)}
                    </div>
                  </div>
                  <button
                    type="button"
                    onClick={() => onRemoveImage(img.id)}
                    className="absolute right-1 top-1 rounded-full bg-[var(--bg-elevated)] p-0.5 text-[var(--text-muted)] hover:text-rose-400"
                    title="移除图片"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </div>
              ))}

              {pinnedSkillIds.map((sid) => {
                const s = skillMap.get(sid);
                if (!s) return null;
                return (
                  <span
                    key={`pin-${sid}`}
                    className="inline-flex items-center gap-1 rounded-md border border-violet-500/30 bg-violet-500/12 px-2 py-1 text-[11.5px] text-violet-300"
                    title="本会话常驻 Skill（可在右侧面板取消）"
                  >
                    <BookOpen className="h-3 w-3" />
                    <span>/{s.name}</span>
                    <span className="text-[10px] opacity-65">常驻</span>
                  </span>
                );
              })}

              {pendingSkillIds
                .filter((sid) => !pinnedSkillIds.includes(sid))
                .map((sid) => {
                  const s = skillMap.get(sid);
                  return (
                    <span
                      key={sid}
                      className="inline-flex items-center gap-1 rounded-md bg-violet-500/15 px-2 py-1 text-[11.5px] text-violet-300"
                    >
                      <BookOpen className="h-3 w-3" />
                      <span>/{s?.name || sid}</span>
                      <button
                        type="button"
                        onClick={() => onRemoveSkillId(sid)}
                        className="ml-0.5 hover:text-white"
                      >
                        <X className="h-3 w-3" />
                      </button>
                    </span>
                  );
                })}

              {pendingFiles.map((f) => (
                <span
                  key={f.id}
                  className="inline-flex items-center gap-1 rounded-md bg-blue-500/15 px-2 py-1 font-mono text-[11.5px] text-blue-300"
                >
                  <FileText className="h-3 w-3" />
                  <span>@{f.relativePath}</span>
                  <button
                    type="button"
                    onClick={() => onRemoveFile(f.id)}
                    className="ml-0.5 hover:text-white"
                  >
                    <X className="h-3 w-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {/* Textarea */}
          <div className="px-3.5 pt-3">
            <textarea
              ref={textareaRef}
              value={text}
              rows={1}
              onChange={(e) => {
                setText(e.target.value);
                detectTrigger(e.target.value, e.target.selectionStart);
              }}
              onKeyDown={handleKeyDown}
              onPaste={(e) => void handlePaste(e)}
              placeholder="直接 Cmd+V 粘贴错误截图、输入 / 调用本地 Skill、@ 引用工作区文件…"
              className="w-full resize-none bg-transparent text-[13.5px] leading-relaxed text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:outline-none"
            />
          </div>

          {/* Toolbar */}
          <div className="flex flex-wrap items-center justify-between gap-2 px-2.5 pb-2.5 pt-1.5">
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => void handlePickImages()}
                className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                title="上传图片或截图"
              >
                <ImagePlus className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">图片</span>
              </button>

              <button
                type="button"
                onClick={onCaptureScreen}
                className="flex items-center gap-1 rounded-lg px-2 py-1.5 text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                title="macOS 区域截屏并直接贴入 (Cmd+Shift+S)"
              >
                <Camera className="h-3.5 w-3.5 text-blue-400" />
                <span className="hidden sm:inline">截屏</span>
              </button>

              <button
                type="button"
                onClick={() => {
                  setText((t) => (t.endsWith(' ') || !t ? `${t}@` : `${t} @`));
                  setPopupMode('file');
                  setPopupQuery('');
                  textareaRef.current?.focus();
                }}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                title="引用本地文件 (@)"
              >
                <AtSign className="h-3.5 w-3.5" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setText((t) => (t.endsWith(' ') || !t ? `${t}/` : `${t} /`));
                  setPopupMode('skill');
                  setPopupQuery('');
                  textareaRef.current?.focus();
                }}
                className="rounded-lg p-1.5 text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                title="调用本地 Skill (/)"
              >
                <Slash className="h-3.5 w-3.5" />
              </button>

              <div className="mx-1 h-4 w-px bg-[var(--border-subtle)]" />

              {/* Permission Mode Segmented Control */}
              <div className="flex items-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] p-0.5 text-[11px]">
                {(
                  [
                    { id: 'ask', label: '询问', icon: Shield, title: '读文件自动执行，写文件与命令需审批' },
                    { id: 'auto', label: '自动', icon: Zap, title: 'Agent 自动执行全部工作区工具' },
                    { id: 'chat', label: '对话', icon: MessageSquare, title: '纯多模态对话，不执行工具' },
                  ] as const
                ).map((mode) => {
                  const Icon = mode.icon;
                  const active = permissionMode === mode.id;
                  return (
                    <button
                      key={mode.id}
                      type="button"
                      onClick={() => onChangePermissionMode(mode.id)}
                      title={mode.title}
                      className={`flex items-center gap-1 rounded-md px-2 py-0.5 font-medium transition-colors ${
                        active
                          ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs'
                          : 'text-[var(--text-muted)] hover:text-[var(--text-secondary)]'
                      }`}
                    >
                      <Icon className="h-3 w-3" />
                      <span>{mode.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center gap-2">
              {pasteNotice && (
                <span className="text-[11px] font-medium text-emerald-400">
                  {pasteNotice}
                </span>
              )}

              {/* Quick Model Selector */}
              <select
                value={activeProfile?.id || ''}
                onChange={(e) => onChangeProfile(e.target.value)}
                className="max-w-[175px] truncate rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)] px-2 py-1 text-[11.5px] text-[var(--text-secondary)] focus:border-blue-500 focus:outline-none"
                title="切换当前会话使用的模型配置"
              >
                {profiles.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.name}
                  </option>
                ))}
              </select>

              {isStreaming ? (
                <button
                  type="button"
                  onClick={onAbort}
                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-rose-600 text-white transition-colors hover:bg-rose-500"
                  title="停止生成 (Esc)"
                >
                  <Square className="h-3.5 w-3.5 fill-current" />
                </button>
              ) : (
                <button
                  type="button"
                  onClick={triggerSend}
                  disabled={
                    !text.trim() &&
                    pendingImages.length === 0 &&
                    pendingFiles.length === 0
                  }
                  className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-white transition-colors hover:bg-blue-500 disabled:cursor-not-allowed disabled:opacity-35"
                  title="发送 (Enter)"
                >
                  <ArrowUp className="h-4 w-4" />
                </button>
              )}
            </div>
          </div>
        </div>

        {activeProfile && !activeProfile.supportsVision && pendingImages.length > 0 && (
          <div className="mt-1.5 text-center text-[11px] text-amber-400">
            当前模型配置未开启“支持图片输入 (Vision)”，可在模型设置中开启或切换多模态模型。
          </div>
        )}
      </div>
    </div>
  );
}
