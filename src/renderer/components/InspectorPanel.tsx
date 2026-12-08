import { useEffect, useState } from 'react';
import {
  BookOpen,
  Check,
  ChevronDown,
  ChevronRight,
  Download,
  ExternalLink,
  FileCode2,
  Folder,
  FolderOpen,
  Info,
  Plus,
  RefreshCw,
} from 'lucide-react';
import type {
  Conversation,
  FileAttachment,
  FileTreeNode,
  LocalSkill,
} from '@shared/types';
import { formatBytes } from '@shared/utils';

interface InspectorPanelProps {
  workspacePath: string;
  conversation: Conversation | null;
  skills: LocalSkill[];
  activeSkillIds: string[];
  userDataDir: string;
  onAttachFile: (file: FileAttachment) => void;
  onToggleSkill: (skillId: string) => void;
  onRefreshSkills: () => void;
  onOpenSkillsManager: () => void;
  onExportMarkdown: () => void;
}

function FileTreeItem({
  node,
  depth,
  onAttachFile,
  onPreviewFile,
}: {
  node: FileTreeNode;
  depth: number;
  onAttachFile: (file: FileAttachment) => void;
  onPreviewFile: (node: FileTreeNode) => void;
}) {
  const [open, setOpen] = useState(depth < 1);

  if (node.isDirectory) {
    return (
      <div>
        <button
          type="button"
          onClick={() => setOpen((v) => !v)}
          style={{ paddingLeft: `${8 + depth * 12}px` }}
          className="flex w-full items-center gap-1.5 rounded-md py-1 pr-2 text-left text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
        >
          {open ? (
            <ChevronDown className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
          ) : (
            <ChevronRight className="h-3 w-3 shrink-0 text-[var(--text-muted)]" />
          )}
          {open ? (
            <FolderOpen className="h-3.5 w-3.5 shrink-0 text-amber-400/90" />
          ) : (
            <Folder className="h-3.5 w-3.5 shrink-0 text-amber-400/75" />
          )}
          <span className="truncate">{node.name}</span>
        </button>
        {open && node.children && (
          <div>
            {node.children.map((child) => (
              <FileTreeItem
                key={child.path}
                node={child}
                depth={depth + 1}
                onAttachFile={onAttachFile}
                onPreviewFile={onPreviewFile}
              />
            ))}
          </div>
        )}
      </div>
    );
  }

  return (
    <div
      style={{ paddingLeft: `${22 + depth * 12}px` }}
      className="group flex items-center gap-1.5 rounded-md py-1 pr-1.5 text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
    >
      <button
        type="button"
        onClick={() => onPreviewFile(node)}
        className="flex min-w-0 flex-1 items-center gap-1.5 text-left"
      >
        <FileCode2 className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
        <span className="truncate font-mono text-[11.5px]">{node.name}</span>
      </button>
      <button
        type="button"
        onClick={() =>
          onAttachFile({
            id: `file_${node.path}`,
            path: node.path,
            relativePath: node.relativePath,
            name: node.name,
            size: node.size ?? 0,
          })
        }
        className="hidden shrink-0 rounded p-0.5 text-blue-400 hover:bg-blue-500/20 group-hover:block"
        title="附加到对话上下文 (@)"
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}

export function InspectorPanel({
  workspacePath,
  conversation,
  skills,
  activeSkillIds,
  userDataDir,
  onAttachFile,
  onToggleSkill,
  onRefreshSkills,
  onOpenSkillsManager,
  onExportMarkdown,
}: InspectorPanelProps) {
  const [tab, setTab] = useState<'files' | 'skills' | 'info'>('skills');
  const [tree, setTree] = useState<FileTreeNode[]>([]);
  const [loadingTree, setLoadingTree] = useState(false);
  const [previewFile, setPreviewFile] = useState<{
    node: FileTreeNode;
    content: string;
    truncated: boolean;
  } | null>(null);

  const loadTree = async () => {
    if (!workspacePath) return;
    setLoadingTree(true);
    try {
      const nodes = await window.zconsole.listWorkspaceTree(workspacePath, 3);
      setTree(nodes);
    } finally {
      setLoadingTree(false);
    }
  };

  useEffect(() => {
    void loadTree();
  }, [workspacePath]);

  const handlePreview = async (node: FileTreeNode) => {
    try {
      const res = await window.zconsole.readLocalFilePreview(node.path, 32 * 1024);
      setPreviewFile({ node, content: res.content, truncated: res.truncated });
    } catch {
      // ignore
    }
  };

  const totalTokens =
    conversation?.messages.reduce(
      (sum, m) => sum + (m.usage?.totalTokens ?? 0),
      0,
    ) ?? 0;

  const modifiedFiles = Array.from(
    new Set(
      (conversation?.messages || []).flatMap((m) =>
        (m.toolCalls || [])
          .filter(
            (tc) =>
              (tc.name === 'write_file' || tc.name === 'edit_file') &&
              tc.status === 'completed' &&
              tc.targetPath,
          )
          .map((tc) => tc.targetPath!),
      ),
    ),
  );

  return (
    <aside className="flex h-full w-[300px] shrink-0 flex-col border-l border-[var(--border-subtle)] bg-[var(--bg-sidebar)]">
      {/* Tabs */}
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-[var(--border-subtle)] px-2.5">
        {(
          [
            { id: 'skills', label: 'Skills', icon: BookOpen },
            { id: 'files', label: '文件', icon: FolderOpen },
            { id: 'info', label: '会话', icon: Info },
          ] as const
        ).map((t) => {
          const Icon = t.icon;
          const active = tab === t.id;
          return (
            <button
              key={t.id}
              type="button"
              onClick={() => setTab(t.id)}
              className={`flex flex-1 items-center justify-center gap-1.5 rounded-lg py-1.5 text-[12px] font-medium transition-colors ${
                active
                  ? 'bg-[var(--bg-elevated)] text-[var(--text-primary)] shadow-xs'
                  : 'text-[var(--text-muted)] hover:text-[var(--text-primary)]'
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{t.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div className="flex-1 overflow-y-auto p-2.5">
        {tab === 'skills' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="text-[11px] font-medium text-[var(--text-muted)]">
                勾选后常驻本会话系统提示词
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={onRefreshSkills}
                  className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  title="重新扫描本地磁盘 Skill"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={onOpenSkillsManager}
                  className="rounded bg-[var(--bg-elevated)] px-2 py-0.5 text-[11px] text-blue-400 hover:bg-[var(--bg-hover)]"
                >
                  管理目录
                </button>
              </div>
            </div>

            {skills.length === 0 ? (
              <div className="rounded-xl border border-dashed border-[var(--border-strong)] p-4 text-center text-[12px] text-[var(--text-muted)]">
                <p>尚未在本地磁盘发现 Skill。</p>
                <button
                  type="button"
                  onClick={onOpenSkillsManager}
                  className="mt-2 rounded-lg bg-blue-600 px-3 py-1 text-[12px] font-medium text-white hover:bg-blue-500"
                >
                  添加本地 Skill 目录
                </button>
              </div>
            ) : (
              skills.map((skill) => {
                const enabled = activeSkillIds.includes(skill.id);
                return (
                  <div
                    key={skill.id}
                    onClick={() => onToggleSkill(skill.id)}
                    className={`cursor-pointer rounded-xl border p-2.5 transition-colors ${
                      enabled
                        ? 'border-violet-500/50 bg-violet-500/10'
                        : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)] hover:border-[var(--border-strong)]'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5">
                          <span className="truncate font-mono text-[12px] font-medium text-[var(--text-primary)]">
                            /{skill.name}
                          </span>
                          <span className="shrink-0 rounded bg-[var(--bg-subtle)] px-1 py-0.5 text-[9.5px] text-[var(--text-muted)]">
                            {skill.source === 'workspace'
                              ? '项目'
                              : skill.source === 'configured'
                                ? '自定义'
                                : '自动发现'}
                          </span>
                        </div>
                        <p className="mt-1 line-clamp-2 text-[11.5px] text-[var(--text-secondary)]">
                          {skill.description}
                        </p>
                      </div>
                      <div
                        className={`mt-0.5 flex h-4 w-4 shrink-0 items-center justify-center rounded border ${
                          enabled
                            ? 'border-violet-500 bg-violet-500 text-white'
                            : 'border-[var(--border-strong)]'
                        }`}
                      >
                        {enabled && <Check className="h-3 w-3" />}
                      </div>
                    </div>
                  </div>
                );
              })
            )}
          </div>
        )}

        {tab === 'files' && (
          <div className="space-y-2">
            <div className="flex items-center justify-between px-1">
              <span className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                {workspacePath.split('/').filter(Boolean).pop()}
              </span>
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  onClick={() => void window.zconsole.revealInFinder(workspacePath)}
                  className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  title="在 Finder 中打开"
                >
                  <ExternalLink className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  onClick={() => void loadTree()}
                  className="rounded p-1 text-[var(--text-muted)] hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
                  title="刷新目录"
                >
                  <RefreshCw
                    className={`h-3.5 w-3.5 ${loadingTree ? 'animate-spin' : ''}`}
                  />
                </button>
              </div>
            </div>

            {previewFile ? (
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <button
                    type="button"
                    onClick={() => setPreviewFile(null)}
                    className="text-[11.5px] text-blue-400 hover:underline"
                  >
                    ← 返回文件树
                  </button>
                  <button
                    type="button"
                    onClick={() =>
                      onAttachFile({
                        id: `file_${previewFile.node.path}`,
                        path: previewFile.node.path,
                        relativePath: previewFile.node.relativePath,
                        name: previewFile.node.name,
                        size: previewFile.node.size ?? 0,
                      })
                    }
                    className="rounded bg-blue-600 px-2 py-0.5 text-[11px] text-white hover:bg-blue-500"
                  >
                    + 引用到对话
                  </button>
                </div>
                <div className="truncate font-mono text-[11px] text-[var(--text-muted)]">
                  {previewFile.node.relativePath} (
                  {formatBytes(previewFile.node.size ?? 0)})
                </div>
                <pre className="max-h-[65vh] overflow-auto rounded-lg border border-[var(--border-subtle)] bg-[var(--code-bg)] p-2.5 font-mono text-[11px] leading-relaxed text-[var(--text-secondary)]">
                  {previewFile.content}
                  {previewFile.truncated ? '\n… [已截断]' : ''}
                </pre>
              </div>
            ) : (
              <div>
                {tree.map((node) => (
                  <FileTreeItem
                    key={node.path}
                    node={node}
                    depth={0}
                    onAttachFile={onAttachFile}
                    onPreviewFile={(n) => void handlePreview(n)}
                  />
                ))}
              </div>
            )}
          </div>
        )}

        {tab === 'info' && (
          <div className="space-y-3 text-[12px]">
            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3 space-y-2">
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">消息数</span>
                <span className="font-mono">{conversation?.messages.length ?? 0}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">累计 Token</span>
                <span className="font-mono">{totalTokens.toLocaleString()}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-[var(--text-muted)]">已激活 Skills</span>
                <span className="font-mono">{activeSkillIds.length}</span>
              </div>
            </div>

            {modifiedFiles.length > 0 && (
              <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
                <div className="mb-2 font-medium text-[var(--text-primary)]">
                  本会话修改的文件
                </div>
                <div className="space-y-1">
                  {modifiedFiles.map((f) => (
                    <div
                      key={f}
                      className="truncate font-mono text-[11px] text-emerald-400"
                    >
                      {f}
                    </div>
                  ))}
                </div>
              </div>
            )}

            <button
              type="button"
              onClick={onExportMarkdown}
              disabled={!conversation || conversation.messages.length === 0}
              className="flex w-full items-center justify-center gap-1.5 rounded-xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] py-2 font-medium text-[var(--text-primary)] transition-colors hover:bg-[var(--bg-hover)] disabled:opacity-40"
            >
              <Download className="h-3.5 w-3.5" />
              导出对话为 Markdown
            </button>

            <div className="rounded-xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-3">
              <div className="text-[11px] text-[var(--text-muted)]">
                本地历史与截图存储路径
              </div>
              <div className="mt-1 break-all font-mono text-[10.5px] text-[var(--text-secondary)]">
                {userDataDir}
              </div>
              <button
                type="button"
                onClick={() => void window.zconsole.revealInFinder(userDataDir)}
                className="mt-2 inline-flex items-center gap-1 text-[11.5px] text-blue-400 hover:underline"
              >
                <ExternalLink className="h-3 w-3" />
                在 Finder 中查看
              </button>
            </div>
          </div>
        )}
      </div>
    </aside>
  );
}
