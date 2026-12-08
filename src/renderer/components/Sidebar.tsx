import { useMemo, useState } from 'react';
import {
  BookOpen,
  FolderOpen,
  Image as ImageIcon,
  Pencil,
  Pin,
  Plus,
  Search,
  Settings,
  Trash2,
} from 'lucide-react';
import type { ConversationMeta, ModelProfile } from '@shared/types';
import { formatRelativeTime, shortenHomePath } from '@shared/utils';

interface SidebarProps {
  conversations: ConversationMeta[];
  activeConversationId: string | null;
  workspacePath: string;
  homeDir: string;
  activeProfile?: ModelProfile;
  skillCount: number;
  onNewThread: () => void;
  onSelectThread: (id: string) => void;
  onRenameThread: (id: string, title: string) => void;
  onTogglePin: (id: string, pinned: boolean) => void;
  onDeleteThread: (id: string) => void;
  onPickWorkspace: () => void;
  onOpenSkills: () => void;
  onOpenSettings: () => void;
}

export function Sidebar({
  conversations,
  activeConversationId,
  workspacePath,
  homeDir,
  activeProfile,
  skillCount,
  onNewThread,
  onSelectThread,
  onRenameThread,
  onTogglePin,
  onDeleteThread,
  onPickWorkspace,
  onOpenSkills,
  onOpenSettings,
}: SidebarProps) {
  const [search, setSearch] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editingTitle, setEditingTitle] = useState('');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    if (!q) return conversations;
    return conversations.filter(
      (c) =>
        c.title.toLowerCase().includes(q) ||
        c.preview.toLowerCase().includes(q) ||
        c.workspacePath.toLowerCase().includes(q),
    );
  }, [conversations, search]);

  const grouped = useMemo(() => {
    const pinned: ConversationMeta[] = [];
    const today: ConversationMeta[] = [];
    const earlier: ConversationMeta[] = [];
    const startOfToday = new Date();
    startOfToday.setHours(0, 0, 0, 0);
    const todayMs = startOfToday.getTime();

    for (const c of filtered) {
      if (c.pinned) pinned.push(c);
      else if (c.updatedAt >= todayMs) today.push(c);
      else earlier.push(c);
    }

    return [
      { label: '置顶对话', items: pinned },
      { label: '今天', items: today },
      { label: '更早记录', items: earlier },
    ].filter((g) => g.items.length > 0);
  }, [filtered]);

  const commitRename = () => {
    if (editingId && editingTitle.trim()) {
      onRenameThread(editingId, editingTitle.trim());
    }
    setEditingId(null);
  };

  return (
    <aside className="flex h-full w-[268px] shrink-0 flex-col border-r border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
      {/* macOS Traffic Lights Top Spacer & Drag Area */}
      <div className="app-drag flex h-12 shrink-0 items-center justify-end px-3 pt-1">
        <span className="font-mono text-[11.5px] font-semibold tracking-tight text-[var(--text-muted)]">
          z-console
        </span>
      </div>

      {/* Primary Action + Search */}
      <div className="space-y-2 px-3 pb-2">
        <button
          type="button"
          onClick={onNewThread}
          className="flex w-full items-center justify-center gap-2 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-3 py-2 text-[13px] font-medium text-[var(--text-primary)] shadow-xs transition-colors hover:bg-[var(--bg-hover)]"
        >
          <Plus className="h-4 w-4 text-blue-400" />
          <span>新建对话</span>
          <span className="ml-auto font-mono text-[10.5px] text-[var(--text-muted)]">
            ⌘N
          </span>
        </button>

        {/* Active Workspace Pill */}
        <button
          type="button"
          onClick={onPickWorkspace}
          className="flex w-full items-center gap-2 rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/60 px-2.5 py-1.5 text-left transition-colors hover:border-[var(--border-strong)]"
          title={`当前工作区：${workspacePath}\n点击切换本地项目目录`}
        >
          <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-400" />
          <div className="min-w-0 flex-1">
            <div className="truncate font-mono text-[11.5px] text-[var(--text-primary)]">
              {workspacePath.split('/').filter(Boolean).pop() || '/'}
            </div>
            <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
              {shortenHomePath(workspacePath, homeDir)}
            </div>
          </div>
        </button>

        {/* Search Conversations */}
        <div className="relative">
          <Search className="pointer-events-none absolute left-2.5 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-[var(--text-muted)]" />
          <input
            type="text"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="搜索历史对话…"
            className="w-full rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-canvas)]/70 py-1.5 pl-8 pr-2.5 text-[12px] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] focus:border-blue-500/60 focus:outline-none"
          />
        </div>
      </div>

      {/* History List */}
      <div className="flex-1 overflow-y-auto px-2 py-1">
        {grouped.length === 0 ? (
          <div className="px-3 py-8 text-center text-[12px] text-[var(--text-muted)]">
            {search ? '无匹配的历史记录' : '对话会自动保存在本地'}
          </div>
        ) : (
          grouped.map((group) => (
            <div key={group.label} className="mb-3">
              <div className="px-2 pb-1 text-[10.5px] font-medium uppercase tracking-wider text-[var(--text-muted)]">
                {group.label}
              </div>
              <div className="space-y-0.5">
                {group.items.map((item) => {
                  const active = item.id === activeConversationId;
                  const isEditing = editingId === item.id;
                  return (
                    <div
                      key={item.id}
                      onClick={() => !isEditing && onSelectThread(item.id)}
                      className={`group relative flex cursor-pointer flex-col rounded-lg px-2.5 py-2 transition-colors ${
                        active
                          ? 'bg-[var(--accent-soft)] text-[var(--text-primary)]'
                          : 'text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]'
                      }`}
                    >
                      {isEditing ? (
                        <input
                          autoFocus
                          value={editingTitle}
                          onChange={(e) => setEditingTitle(e.target.value)}
                          onBlur={commitRename}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter') commitRename();
                            if (e.key === 'Escape') setEditingId(null);
                          }}
                          onClick={(e) => e.stopPropagation()}
                          className="w-full rounded border border-blue-500 bg-[var(--bg-elevated)] px-1.5 py-0.5 text-[12.5px] text-[var(--text-primary)] focus:outline-none"
                        />
                      ) : (
                        <div className="flex items-center gap-1.5 pr-12">
                          {item.pinned && (
                            <Pin className="h-3 w-3 shrink-0 text-amber-400" />
                          )}
                          <span className="truncate text-[12.5px] font-medium">
                            {item.title}
                          </span>
                        </div>
                      )}

                      <div className="mt-0.5 flex items-center gap-1.5 text-[10.5px] text-[var(--text-muted)]">
                        <span>{formatRelativeTime(item.updatedAt)}</span>
                        {item.hasImages && (
                          <span className="inline-flex items-center gap-0.5 text-blue-400">
                            <ImageIcon className="h-2.5 w-2.5" />
                            图
                          </span>
                        )}
                        <span className="truncate opacity-75">
                          · {item.workspacePath.split('/').filter(Boolean).pop()}
                        </span>
                      </div>

                      {!isEditing && (
                        <div
                          onClick={(e) => e.stopPropagation()}
                          className="absolute right-1.5 top-1.5 hidden items-center gap-0.5 rounded-md bg-[var(--bg-elevated)]/95 p-0.5 shadow-sm group-hover:flex"
                        >
                          <button
                            type="button"
                            onClick={() => onTogglePin(item.id, !item.pinned)}
                            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-amber-400"
                            title={item.pinned ? '取消置顶' : '置顶'}
                          >
                            <Pin className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              setEditingId(item.id);
                              setEditingTitle(item.title);
                            }}
                            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                            title="重命名"
                          >
                            <Pencil className="h-3 w-3" />
                          </button>
                          <button
                            type="button"
                            onClick={() => onDeleteThread(item.id)}
                            className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-rose-400"
                            title="删除对话"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          ))
        )}
      </div>

      {/* Bottom Controls: Local Skills & Model Settings */}
      <div className="space-y-1 border-t border-[var(--border-subtle)] p-2.5">
        <button
          type="button"
          onClick={onOpenSkills}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <BookOpen className="h-4 w-4 text-violet-400" />
          <span>本地 Skills 配置</span>
          <span className="ml-auto rounded-full bg-[var(--bg-subtle)] px-1.5 py-0.5 font-mono text-[10.5px] text-[var(--text-muted)]">
            {skillCount}
          </span>
        </button>

        <button
          type="button"
          onClick={onOpenSettings}
          className="flex w-full items-center gap-2 rounded-lg px-2.5 py-1.5 text-[12.5px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          <Settings className="h-4 w-4 text-blue-400" />
          <div className="min-w-0 flex-1 text-left">
            <div className="truncate">模型地址与设置</div>
            {activeProfile && (
              <div className="truncate font-mono text-[10px] text-[var(--text-muted)]">
                {activeProfile.model}
              </div>
            )}
          </div>
          <span
            className={`h-2 w-2 shrink-0 rounded-full ${
              activeProfile?.apiKey ? 'bg-emerald-400' : 'bg-amber-400'
            }`}
            title={activeProfile?.apiKey ? '已配置 API Key' : '尚未配置 API Key'}
          />
        </button>
      </div>
    </aside>
  );
}
