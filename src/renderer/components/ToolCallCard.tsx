import { useState } from 'react';
import {
  AlertCircle,
  BookOpen,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  FileCode2,
  FileEdit,
  FilePlus2,
  FolderTree,
  Loader2,
  Search,
  ShieldAlert,
  Terminal,
  X,
} from 'lucide-react';
import type { ApprovalDecision, ToolCallRecord } from '@shared/types';

interface ToolCallCardProps {
  toolCall: ToolCallRecord;
  onApproval?: (decision: ApprovalDecision['decision']) => void;
}

function getToolMeta(toolCall: ToolCallRecord) {
  const args = toolCall.parsedArgs ?? {};
  switch (toolCall.name) {
    case 'read_file':
      return {
        icon: FileCode2,
        label: '读取文件',
        summary: String(args.path || toolCall.targetPath || ''),
      };
    case 'write_file':
      return {
        icon: FilePlus2,
        label: '写入文件',
        summary: String(args.path || toolCall.targetPath || ''),
      };
    case 'edit_file':
      return {
        icon: FileEdit,
        label: '编辑文件',
        summary: String(args.path || toolCall.targetPath || ''),
      };
    case 'run_command':
      return {
        icon: Terminal,
        label: '执行终端命令',
        summary: String(args.command || ''),
      };
    case 'grep_search':
      return {
        icon: Search,
        label: '搜索代码',
        summary: String(args.pattern || ''),
      };
    case 'find_files':
      return {
        icon: Search,
        label: '查找文件',
        summary: String(args.query || ''),
      };
    case 'list_directory':
      return {
        icon: FolderTree,
        label: '浏览目录',
        summary: String(args.path || '.'),
      };
    case 'read_skill':
      return {
        icon: BookOpen,
        label: '加载本地 Skill',
        summary: String(args.name || ''),
      };
    default:
      return {
        icon: Terminal,
        label: toolCall.name,
        summary: toolCall.argumentsJson.slice(0, 80),
      };
  }
}

function UnifiedDiffView({ diff }: { diff: string }) {
  const lines = diff.split('\n');
  return (
    <div className="max-h-72 overflow-auto rounded-md border border-[var(--border-subtle)] bg-[var(--code-bg)] font-mono text-[11.5px] leading-5">
      {lines.map((line, idx) => {
        let rowClass = 'px-3 text-[var(--text-secondary)]';
        if (line.startsWith('+++') || line.startsWith('---')) {
          rowClass = 'px-3 text-[var(--text-muted)] font-semibold';
        } else if (line.startsWith('@@')) {
          rowClass = 'px-3 bg-blue-500/10 text-blue-400';
        } else if (line.startsWith('+')) {
          rowClass = 'px-3 bg-emerald-500/15 text-emerald-300';
        } else if (line.startsWith('-')) {
          rowClass = 'px-3 bg-rose-500/15 text-rose-300';
        }
        return (
          <div key={idx} className={`${rowClass} whitespace-pre`}>
            {line || ' '}
          </div>
        );
      })}
    </div>
  );
}

export function ToolCallCard({ toolCall, onApproval }: ToolCallCardProps) {
  const needsApproval = toolCall.status === 'pending_approval';
  const [expanded, setExpanded] = useState(
    needsApproval || toolCall.name === 'run_command' || Boolean(toolCall.diff),
  );
  const meta = getToolMeta(toolCall);
  const Icon = meta.icon;

  const durationMs =
    toolCall.finishedAt && toolCall.startedAt
      ? toolCall.finishedAt - toolCall.startedAt
      : null;

  return (
    <div
      className={`my-2 overflow-hidden rounded-xl border transition-colors ${
        needsApproval
          ? 'border-amber-500/50 bg-amber-500/[0.06]'
          : toolCall.status === 'error'
            ? 'border-rose-500/40 bg-rose-500/[0.05]'
            : 'border-[var(--border-subtle)] bg-[var(--bg-elevated)]'
      }`}
    >
      <button
        type="button"
        onClick={() => setExpanded((v) => !v)}
        className="flex w-full items-center gap-2.5 px-3 py-2 text-left transition-colors hover:bg-[var(--bg-hover)]"
      >
        {expanded ? (
          <ChevronDown className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5 shrink-0 text-[var(--text-muted)]" />
        )}
        <Icon className="h-3.5 w-3.5 shrink-0 text-[var(--text-secondary)]" />
        <span className="shrink-0 text-[12px] font-medium text-[var(--text-primary)]">
          {meta.label}
        </span>
        {meta.summary && (
          <span className="min-w-0 flex-1 truncate font-mono text-[11.5px] text-[var(--text-muted)]">
            {meta.summary}
          </span>
        )}
        <span className="ml-auto flex shrink-0 items-center gap-1.5 text-[11px]">
          {durationMs !== null && (
            <span className="font-mono text-[var(--text-muted)]">
              {durationMs < 1000
                ? `${durationMs}ms`
                : `${(durationMs / 1000).toFixed(1)}s`}
            </span>
          )}
          {toolCall.status === 'pending_approval' && (
            <span className="flex items-center gap-1 rounded-full bg-amber-500/20 px-2 py-0.5 text-amber-300">
              <ShieldAlert className="h-3 w-3" />
              等待审批
            </span>
          )}
          {toolCall.status === 'running' && (
            <Loader2 className="h-3.5 w-3.5 animate-spin text-blue-400" />
          )}
          {toolCall.status === 'completed' && (
            <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
          )}
          {toolCall.status === 'denied' && (
            <span className="rounded-full bg-[var(--bg-subtle)] px-2 py-0.5 text-[var(--text-muted)]">
              已拒绝
            </span>
          )}
          {toolCall.status === 'error' && (
            <AlertCircle className="h-3.5 w-3.5 text-rose-400" />
          )}
        </span>
      </button>

      {expanded && (
        <div className="space-y-2 border-t border-[var(--border-subtle)] px-3 py-2.5 text-[12px]">
          {toolCall.name === 'run_command' && (
            <div className="rounded-md bg-[var(--code-bg)] px-2.5 py-1.5 font-mono text-[11.5px] text-emerald-400">
              $ {String(toolCall.parsedArgs?.command || '')}
            </div>
          )}

          {toolCall.diff && <UnifiedDiffView diff={toolCall.diff} />}

          {toolCall.output && (
            <pre className="max-h-64 overflow-auto whitespace-pre-wrap break-all rounded-md bg-[var(--code-bg)] p-2.5 font-mono text-[11.5px] leading-relaxed text-[var(--text-secondary)]">
              {toolCall.output}
            </pre>
          )}

          {toolCall.error && (
            <div className="rounded-md bg-rose-500/10 px-2.5 py-1.5 font-mono text-[11.5px] text-rose-300">
              {toolCall.error}
            </div>
          )}

          {!toolCall.diff && !toolCall.output && !toolCall.error && toolCall.name !== 'run_command' && (
            <pre className="max-h-40 overflow-auto rounded-md bg-[var(--code-bg)] p-2 font-mono text-[11px] text-[var(--text-muted)]">
              {toolCall.argumentsJson}
            </pre>
          )}
        </div>
      )}

      {needsApproval && onApproval && (
        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-amber-500/30 bg-amber-500/[0.08] px-3 py-2">
          <span className="text-[12px] text-amber-200/90">
            确认允许 AI 在工作区执行此操作？
          </span>
          <div className="flex items-center gap-1.5">
            <button
              type="button"
              onClick={() => onApproval('deny')}
              className="flex items-center gap-1 rounded-md border border-[var(--border-strong)] bg-[var(--bg-elevated)] px-2.5 py-1 text-[12px] text-[var(--text-secondary)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
            >
              <X className="h-3.5 w-3.5" />
              拒绝
            </button>
            <button
              type="button"
              onClick={() => onApproval('approve_session')}
              className="rounded-md border border-blue-500/40 bg-blue-500/15 px-2.5 py-1 text-[12px] font-medium text-blue-300 transition-colors hover:bg-blue-500/25"
            >
              本会话自动允许
            </button>
            <button
              type="button"
              onClick={() => onApproval('approve')}
              className="flex items-center gap-1 rounded-md bg-emerald-600 px-3 py-1 text-[12px] font-medium text-white transition-colors hover:bg-emerald-500"
            >
              <Check className="h-3.5 w-3.5" />
              允许执行
            </button>
          </div>
        </div>
      )}
    </div>
  );
}
