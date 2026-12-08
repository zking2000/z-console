import { useEffect, useState } from 'react';
import {
  BookOpen,
  ExternalLink,
  FolderPlus,
  Plus,
  RefreshCw,
  Save,
  Trash2,
  X,
} from 'lucide-react';
import type { AppConfig, LocalSkill } from '@shared/types';
import { shortenHomePath } from '@shared/utils';

interface SkillsModalProps {
  open: boolean;
  config: AppConfig;
  skills: LocalSkill[];
  homeDir: string;
  onClose: () => void;
  onSaveConfig: (config: AppConfig) => Promise<void>;
  onRefreshSkills: () => Promise<void>;
}

export function SkillsModal({
  open,
  config,
  skills,
  homeDir,
  onClose,
  onSaveConfig,
  onRefreshSkills,
}: SkillsModalProps) {
  const [selectedSkill, setSelectedSkill] = useState<LocalSkill | null>(null);
  const [editorContent, setEditorContent] = useState('');
  const [dirty, setDirty] = useState(false);
  const [savingEdit, setSavingEdit] = useState(false);
  const [creating, setCreating] = useState(false);
  const [newName, setNewName] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newBody, setNewBody] = useState(
    '# 使用说明\n\n当用户提问涉及该领域时，按以下步骤执行：\n1. ...\n2. ...\n',
  );
  const [newDir, setNewDir] = useState('');

  useEffect(() => {
    if (!open) return;
    if (skills.length > 0 && !selectedSkill) {
      setSelectedSkill(skills[0]);
      setEditorContent(skills[0].content);
      setDirty(false);
    }
    if (!newDir) {
      setNewDir(config.skillDirectories[0] || `${homeDir}/.agents/skills`);
    }
  }, [open, skills]);

  if (!open) return null;

  const handleAddDirectory = async () => {
    const picked = await window.zconsole.pickDirectory('选择本地 Skills 所在目录');
    if (!picked) return;
    const nextDirs = Array.from(new Set([...config.skillDirectories, picked]));
    await onSaveConfig({ ...config, skillDirectories: nextDirs });
    await onRefreshSkills();
  };

  const handleRemoveDirectory = async (dir: string) => {
    const nextDirs = config.skillDirectories.filter((d) => d !== dir);
    await onSaveConfig({ ...config, skillDirectories: nextDirs });
    await onRefreshSkills();
  };

  const handleSaveSkillEdit = async () => {
    if (!selectedSkill) return;
    setSavingEdit(true);
    try {
      const updated = await window.zconsole.updateLocalSkill(
        selectedSkill.filePath,
        editorContent,
      );
      setSelectedSkill(updated);
      setDirty(false);
      await onRefreshSkills();
    } finally {
      setSavingEdit(false);
    }
  };

  const handleCreateSkill = async () => {
    if (!newName.trim() || !newDir.trim()) return;
    setSavingEdit(true);
    try {
      const created = await window.zconsole.createLocalSkill({
        directory: newDir.trim(),
        name: newName.trim(),
        description: newDesc.trim() || 'Custom local skill',
        body: newBody,
      });
      if (!config.skillDirectories.includes(newDir.trim())) {
        await onSaveConfig({
          ...config,
          skillDirectories: [...config.skillDirectories, newDir.trim()],
        });
      }
      await onRefreshSkills();
      setCreating(false);
      setNewName('');
      setNewDesc('');
      setSelectedSkill(created);
      setEditorContent(created.content);
      setDirty(false);
    } finally {
      setSavingEdit(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs"
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        className="flex h-[650px] w-full max-w-5xl flex-col overflow-hidden rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-2xl"
      >
        {/* Header */}
        <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-5 py-3.5">
          <div className="flex items-center gap-2.5">
            <BookOpen className="h-4 w-4 text-violet-400" />
            <h2 className="text-[15px] font-semibold">本地磁盘 Skills 管理</h2>
            <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 font-mono text-[11px] text-[var(--text-muted)]">
              已加载 {skills.length} 个
            </span>
          </div>
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => void onRefreshSkills()}
              className="flex items-center gap-1 rounded-lg border border-[var(--border-subtle)] px-2.5 py-1 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
            >
              <RefreshCw className="h-3.5 w-3.5" />
              重新扫描
            </button>
            <button
              type="button"
              onClick={() => setCreating(true)}
              className="flex items-center gap-1 rounded-lg bg-violet-600 px-3 py-1 text-[12px] font-medium text-white hover:bg-violet-500"
            >
              <Plus className="h-3.5 w-3.5" />
              新建本地 Skill
            </button>
            <button
              type="button"
              onClick={onClose}
              className="rounded-lg p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-4 w-4" />
            </button>
          </div>
        </div>

        <div className="flex min-h-0 flex-1">
          {/* Left column: Directories & Discovered Skills */}
          <div className="flex w-80 shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
            {/* Configured Directories */}
            <div className="border-b border-[var(--border-subtle)] p-3">
              <div className="mb-2 flex items-center justify-between">
                <span className="text-[11px] font-semibold uppercase tracking-wider text-[var(--text-muted)]">
                  自定义磁盘目录
                </span>
                <button
                  type="button"
                  onClick={() => void handleAddDirectory()}
                  className="flex items-center gap-1 rounded-md bg-blue-600/15 px-2 py-0.5 text-[11.5px] font-medium text-blue-400 hover:bg-blue-600/25"
                >
                  <FolderPlus className="h-3 w-3" />
                  添加文件夹
                </button>
              </div>
              {config.skillDirectories.length === 0 ? (
                <p className="text-[11.5px] text-[var(--text-muted)]">
                  已开启自动扫描（~/.agents/skills、~/.opencode/skills、~/.claude/skills 等），也可添加任意本地文件夹。
                </p>
              ) : (
                <div className="space-y-1">
                  {config.skillDirectories.map((dir) => (
                    <div
                      key={dir}
                      className="flex items-center gap-1.5 rounded-md bg-[var(--bg-elevated)] px-2 py-1 text-[11.5px]"
                    >
                      <span
                        className="min-w-0 flex-1 truncate font-mono text-[var(--text-secondary)]"
                        title={dir}
                      >
                        {shortenHomePath(dir, homeDir)}
                      </span>
                      <button
                        type="button"
                        onClick={() => void window.zconsole.revealInFinder(dir)}
                        className="text-[var(--text-muted)] hover:text-blue-400"
                        title="在 Finder 中打开"
                      >
                        <ExternalLink className="h-3 w-3" />
                      </button>
                      <button
                        type="button"
                        onClick={() => void handleRemoveDirectory(dir)}
                        className="text-[var(--text-muted)] hover:text-rose-400"
                        title="移除目录"
                      >
                        <Trash2 className="h-3 w-3" />
                      </button>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Skills List */}
            <div className="flex-1 space-y-1 overflow-y-auto p-2.5">
              {skills.map((skill) => {
                const active = !creating && selectedSkill?.id === skill.id;
                return (
                  <button
                    key={skill.id}
                    type="button"
                    onClick={() => {
                      setCreating(false);
                      setSelectedSkill(skill);
                      setEditorContent(skill.content);
                      setDirty(false);
                    }}
                    className={`w-full rounded-lg p-2.5 text-left transition-colors ${
                      active
                        ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                        : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="truncate font-mono text-[12px] font-medium">
                        /{skill.name}
                      </span>
                      <span className="shrink-0 rounded bg-[var(--bg-subtle)] px-1.5 py-0.2 text-[9.5px] text-[var(--text-muted)]">
                        {skill.source}
                      </span>
                    </div>
                    <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-muted)]">
                      {skill.description}
                    </p>
                  </button>
                );
              })}
            </div>
          </div>

          {/* Right column: Create or Inspect/Edit SKILL.md */}
          <div className="flex min-w-0 flex-1 flex-col p-5">
            {creating ? (
              <div className="flex flex-1 flex-col gap-3">
                <h3 className="text-[14px] font-semibold">新建本地 SKILL.md</h3>
                <div className="grid grid-cols-2 gap-3">
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                      Skill 名称（可通过 /名称 调用）
                    </label>
                    <input
                      type="text"
                      value={newName}
                      onChange={(e) => setNewName(e.target.value)}
                      placeholder="例如 debug-react-error"
                      className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 font-mono text-[12.5px]"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                      保存目录
                    </label>
                    <div className="flex gap-1.5">
                      <input
                        type="text"
                        value={newDir}
                        onChange={(e) => setNewDir(e.target.value)}
                        className="min-w-0 flex-1 rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-2.5 py-1.5 font-mono text-[12px]"
                      />
                      <button
                        type="button"
                        onClick={async () => {
                          const p = await window.zconsole.pickDirectory('选择保存目录');
                          if (p) setNewDir(p);
                        }}
                        className="rounded-lg border border-[var(--border-strong)] px-2.5 text-[12px] hover:bg-[var(--bg-hover)]"
                      >
                        浏览
                      </button>
                    </div>
                  </div>
                </div>
                <div>
                  <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                    简短描述
                  </label>
                  <input
                    type="text"
                    value={newDesc}
                    onChange={(e) => setNewDesc(e.target.value)}
                    placeholder="用于描述何时触发该 Skill…"
                    className="w-full rounded-lg border border-[var(--border-strong)] bg-[var(--bg-canvas)] px-3 py-1.5 text-[12.5px]"
                  />
                </div>
                <div className="flex flex-1 flex-col">
                  <label className="mb-1 block text-[12px] text-[var(--text-secondary)]">
                    Skill 提示词正文 (Markdown)
                  </label>
                  <textarea
                    value={newBody}
                    onChange={(e) => setNewBody(e.target.value)}
                    className="flex-1 resize-none rounded-xl border border-[var(--border-strong)] bg-[var(--code-bg)] p-3 font-mono text-[12.5px] leading-relaxed focus:border-blue-500 focus:outline-none"
                  />
                </div>
                <div className="flex justify-end gap-2">
                  <button
                    type="button"
                    onClick={() => setCreating(false)}
                    className="rounded-lg border border-[var(--border-strong)] px-3.5 py-1.5 text-[12px]"
                  >
                    取消
                  </button>
                  <button
                    type="button"
                    onClick={() => void handleCreateSkill()}
                    disabled={!newName.trim() || savingEdit}
                    className="rounded-lg bg-violet-600 px-4 py-1.5 text-[12px] font-medium text-white hover:bg-violet-500 disabled:opacity-45"
                  >
                    写入磁盘并加载
                  </button>
                </div>
              </div>
            ) : selectedSkill ? (
              <div className="flex flex-1 flex-col gap-3">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <div className="font-mono text-[14px] font-semibold">
                      /{selectedSkill.name}
                    </div>
                    <div className="mt-0.5 truncate font-mono text-[11px] text-[var(--text-muted)]">
                      {shortenHomePath(selectedSkill.filePath, homeDir)}
                    </div>
                  </div>
                  <div className="flex shrink-0 items-center gap-2">
                    <button
                      type="button"
                      onClick={() =>
                        void window.zconsole.revealInFinder(selectedSkill.filePath)
                      }
                      className="flex items-center gap-1 rounded-lg border border-[var(--border-strong)] px-2.5 py-1 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
                    >
                      <ExternalLink className="h-3.5 w-3.5" />
                      Finder
                    </button>
                    <button
                      type="button"
                      onClick={() => void handleSaveSkillEdit()}
                      disabled={!dirty || savingEdit}
                      className="flex items-center gap-1 rounded-lg bg-blue-600 px-3 py-1 text-[12px] font-medium text-white hover:bg-blue-500 disabled:opacity-40"
                    >
                      <Save className="h-3.5 w-3.5" />
                      保存修改
                    </button>
                  </div>
                </div>
                <textarea
                  value={editorContent}
                  onChange={(e) => {
                    setEditorContent(e.target.value);
                    setDirty(true);
                  }}
                  className="flex-1 resize-none rounded-xl border border-[var(--border-strong)] bg-[var(--code-bg)] p-3.5 font-mono text-[12.5px] leading-relaxed text-[var(--text-primary)] focus:border-blue-500 focus:outline-none"
                />
              </div>
            ) : (
              <div className="flex flex-1 items-center justify-center text-[13px] text-[var(--text-muted)]">
                选择一个本地 Skill 查看或编辑，或点击右上角“新建本地 Skill”。
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
