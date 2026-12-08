import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  Copy,
  FileText,
  Sparkles,
  User,
} from 'lucide-react';
import type {
  ApprovalDecision,
  ChatMessage,
  ImageAttachment,
  LocalSkill,
} from '@shared/types';
import { getAttachmentSrc } from '@renderer/lib/media';
import { MarkdownRenderer } from './MarkdownRenderer';
import { ToolCallCard } from './ToolCallCard';

interface MessageListProps {
  messages: ChatMessage[];
  skills: LocalSkill[];
  isStreaming: boolean;
  onImageClick: (image: ImageAttachment) => void;
  onToolApproval: (
    toolCallId: string,
    decision: ApprovalDecision['decision'],
  ) => void;
}

function ReasoningBlock({
  reasoning,
  isStreaming,
}: {
  reasoning: string;
  isStreaming: boolean;
}) {
  const [open, setOpen] = useState(false);
  return (
    <div className="mb-2.5 overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-subtle)]/60">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        className="flex w-full items-center gap-2 px-3 py-1.5 text-left text-[12px] text-[var(--text-secondary)] hover:bg-[var(--bg-hover)]"
      >
        {open ? (
          <ChevronDown className="h-3.5 w-3.5" />
        ) : (
          <ChevronRight className="h-3.5 w-3.5" />
        )}
        <Brain className="h-3.5 w-3.5 text-violet-400" />
        <span>{isStreaming ? '深度思考中…' : '思考过程'}</span>
        <span className="ml-auto font-mono text-[11px] text-[var(--text-muted)]">
          {reasoning.length} 字
        </span>
      </button>
      {open && (
        <div className="max-h-64 overflow-auto whitespace-pre-wrap border-t border-[var(--border-subtle)] px-3 py-2 text-[12px] leading-relaxed text-[var(--text-secondary)]">
          {reasoning}
        </div>
      )}
    </div>
  );
}

function CopyMessageButton({ text }: { text: string }) {
  const [copied, setCopied] = useState(false);
  return (
    <button
      type="button"
      onClick={() => {
        void navigator.clipboard.writeText(text);
        setCopied(true);
        setTimeout(() => setCopied(false), 1500);
      }}
      className="flex items-center gap-1 rounded px-1.5 py-0.5 text-[11px] text-[var(--text-muted)] transition-colors hover:bg-[var(--bg-hover)] hover:text-[var(--text-primary)]"
      title="复制回复"
    >
      {copied ? (
        <Check className="h-3 w-3 text-emerald-400" />
      ) : (
        <Copy className="h-3 w-3" />
      )}
    </button>
  );
}

export function MessageList({
  messages,
  skills,
  isStreaming,
  onImageClick,
  onToolApproval,
}: MessageListProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const autoScrollRef = useRef(true);
  const skillMap = new Map(skills.map((s) => [s.id, s]));

  const handleScroll = () => {
    const el = containerRef.current;
    if (!el) return;
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    autoScrollRef.current = distanceFromBottom < 120;
  };

  useEffect(() => {
    const el = containerRef.current;
    if (!el || !autoScrollRef.current) return;
    el.scrollTop = el.scrollHeight;
  }, [messages, isStreaming]);

  return (
    <div
      ref={containerRef}
      onScroll={handleScroll}
      className="flex-1 overflow-y-auto px-6 py-5"
    >
      <div className="mx-auto flex max-w-3xl flex-col gap-5 pb-6">
        {messages.map((msg, idx) => {
          const isLastAssistant =
            msg.role === 'assistant' && idx === messages.length - 1;
          const activeStreaming = isLastAssistant && isStreaming;

          if (msg.role === 'user') {
            return (
              <div key={msg.id} className="flex justify-end">
                <div className="max-w-[85%] space-y-2 rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-4 py-3 shadow-xs">
                  {msg.images && msg.images.length > 0 && (
                    <div className="flex flex-wrap gap-2">
                      {msg.images.map((img) => (
                        <button
                          key={img.id}
                          type="button"
                          onClick={() => onImageClick(img)}
                          className="group relative overflow-hidden rounded-lg border border-[var(--border-subtle)] bg-black/20 transition-transform hover:scale-[1.02]"
                        >
                          <img
                            src={getAttachmentSrc(img)}
                            alt={img.name}
                            className="max-h-48 max-w-[260px] object-contain"
                          />
                          <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/70 to-transparent px-2 py-1 text-left text-[10px] text-white/90 opacity-0 transition-opacity group-hover:opacity-100">
                            {img.name}
                          </div>
                        </button>
                      ))}
                    </div>
                  )}

                  {((msg.files && msg.files.length > 0) ||
                    (msg.skillIds && msg.skillIds.length > 0)) && (
                    <div className="flex flex-wrap gap-1.5">
                      {msg.skillIds?.map((sid) => {
                        const s = skillMap.get(sid);
                        return (
                          <span
                            key={sid}
                            className="inline-flex items-center gap-1 rounded-md bg-violet-500/15 px-2 py-0.5 text-[11px] font-medium text-violet-300"
                          >
                            <BookOpen className="h-3 w-3" />/{s?.name || sid}
                          </span>
                        );
                      })}
                      {msg.files?.map((f) => (
                        <span
                          key={f.id}
                          className="inline-flex items-center gap-1 rounded-md bg-blue-500/15 px-2 py-0.5 font-mono text-[11px] text-blue-300"
                        >
                          <FileText className="h-3 w-3" />@{f.relativePath}
                        </span>
                      ))}
                    </div>
                  )}

                  {msg.content && (
                    <div className="whitespace-pre-wrap text-[13.5px] leading-relaxed text-[var(--text-primary)]">
                      {msg.content}
                    </div>
                  )}

                  <div className="flex items-center justify-end gap-1.5 text-[10.5px] text-[var(--text-muted)]">
                    <User className="h-3 w-3" />
                    <span>
                      {new Date(msg.createdAt).toLocaleTimeString([], {
                        hour: '2-digit',
                        minute: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              </div>
            );
          }

          return (
            <div key={msg.id} className="group flex gap-3">
              <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-lg border border-[var(--border-subtle)] bg-[var(--bg-elevated)] text-blue-400">
                <Sparkles className="h-3.5 w-3.5" />
              </div>
              <div className="min-w-0 flex-1">
                <div className="mb-1 flex items-center gap-2 text-[11.5px] text-[var(--text-muted)]">
                  <span className="font-medium text-[var(--text-secondary)]">
                    {msg.modelName || 'z-console'}
                  </span>
                  {msg.usage && (
                    <span className="font-mono text-[10.5px]">
                      {msg.usage.totalTokens.toLocaleString()} tokens
                    </span>
                  )}
                  {msg.aborted && (
                    <span className="rounded bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[10px]">
                      已中止
                    </span>
                  )}
                  <div className="ml-auto opacity-0 transition-opacity group-hover:opacity-100">
                    {msg.content && <CopyMessageButton text={msg.content} />}
                  </div>
                </div>

                {msg.reasoning && (
                  <ReasoningBlock
                    reasoning={msg.reasoning}
                    isStreaming={activeStreaming && !msg.content}
                  />
                )}

                {msg.toolCalls && msg.toolCalls.length > 0 && (
                  <div className="mb-2">
                    {msg.toolCalls.map((tc) => (
                      <ToolCallCard
                        key={tc.id}
                        toolCall={tc}
                        onApproval={(decision) => onToolApproval(tc.id, decision)}
                      />
                    ))}
                  </div>
                )}

                {msg.content ? (
                  <div
                    className={
                      msg.isError
                        ? 'rounded-xl border border-rose-500/35 bg-rose-500/10 p-3 text-rose-200'
                        : ''
                    }
                  >
                    <MarkdownRenderer content={msg.content} />
                  </div>
                ) : (
                  activeStreaming && (
                    <div className="flex items-center gap-2 py-2 text-[12.5px] text-[var(--text-muted)]">
                      <span className="inline-block h-2 w-2 animate-pulse rounded-full bg-blue-400" />
                      <span>正在分析与思考…</span>
                    </div>
                  )
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
