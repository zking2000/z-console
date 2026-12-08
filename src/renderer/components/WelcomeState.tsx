import {
  BookOpen,
  Camera,
  FolderOpen,
  Settings,
  Sparkles,
} from 'lucide-react';
import type { ModelProfile } from '@shared/types';
import { shortenHomePath } from '@shared/utils';

interface WelcomeStateProps {
  workspacePath: string;
  homeDir: string;
  activeProfile?: ModelProfile;
  skillCount: number;
  onCaptureScreen: () => void;
  onPickWorkspace: () => void;
  onOpenSkills: () => void;
  onOpenSettings: () => void;
  onQuickPrompt: (prompt: string) => void;
}

export function WelcomeState({
  workspacePath,
  homeDir,
  activeProfile,
  skillCount,
  onCaptureScreen,
  onPickWorkspace,
  onOpenSkills,
  onOpenSettings,
  onQuickPrompt,
}: WelcomeStateProps) {
  return (
    <div className="flex flex-1 flex-col items-center justify-center overflow-y-auto px-6 py-10">
      <div className="w-full max-w-2xl space-y-6">
        <div className="text-center">
          <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl border border-[var(--border-strong)] bg-[var(--bg-elevated)] shadow-sm">
            <Sparkles className="h-6 w-6 text-blue-400" />
          </div>
          <h1 className="text-[22px] font-semibold tracking-tight text-[var(--text-primary)]">
            z-console
          </h1>
          <p className="mt-1 text-[13px] text-[var(--text-secondary)]">
            直接粘贴报错截图、挂载本地 Skill、在当前项目目录中协作排查与改代码
          </p>
        </div>

        {/* Status Chips */}
        <div className="flex flex-wrap items-center justify-center gap-2 text-[11.5px]">
          <button
            type="button"
            onClick={onPickWorkspace}
            className="flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <FolderOpen className="h-3.5 w-3.5 text-amber-400" />
            <span className="max-w-[240px] truncate font-mono">
              {shortenHomePath(workspacePath, homeDir)}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <span
              className={`h-2 w-2 rounded-full ${
                activeProfile?.apiKey ? 'bg-emerald-400' : 'bg-amber-400'
              }`}
            />
            <span className="font-mono">
              {activeProfile?.model || '未配置模型'}
            </span>
          </button>

          <button
            type="button"
            onClick={onOpenSkills}
            className="flex items-center gap-1.5 rounded-full border border-[var(--border-subtle)] bg-[var(--bg-elevated)] px-3 py-1 text-[var(--text-secondary)] hover:border-[var(--border-strong)] hover:text-[var(--text-primary)]"
          >
            <BookOpen className="h-3.5 w-3.5 text-violet-400" />
            <span>{skillCount} 个本地 Skills</span>
          </button>
        </div>

        {/* Quick Action Cards */}
        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <button
            type="button"
            onClick={onCaptureScreen}
            className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-left transition-all hover:border-blue-500/50 hover:bg-[var(--bg-hover)]"
          >
            <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]">
              <Camera className="h-4 w-4 text-blue-400" />
              <span>区域截屏并分析报错</span>
              <span className="ml-auto font-mono text-[10.5px] text-[var(--text-muted)]">
                ⌘⇧S
              </span>
            </div>
            <p className="mt-1.5 text-[12px] text-[var(--text-muted)]">
              框选 VS Code / 终端 / 浏览器报错区域，自动贴入输入框或直接 Cmd+V 粘贴剪贴板截图
            </p>
          </button>

          <button
            type="button"
            onClick={() =>
              onQuickPrompt('请先浏览当前工作区的目录结构和核心配置，总结项目技术栈与启动方式。')
            }
            className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-left transition-all hover:border-emerald-500/50 hover:bg-[var(--bg-hover)]"
          >
            <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]">
              <FolderOpen className="h-4 w-4 text-emerald-400" />
              <span>分析当前项目代码</span>
            </div>
            <p className="mt-1.5 text-[12px] text-[var(--text-muted)]">
              以 Codex Agent 模式读取工作区目录、搜索关键代码并在审批后修改文件或运行命令
            </p>
          </button>

          <button
            type="button"
            onClick={onOpenSkills}
            className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-left transition-all hover:border-violet-500/50 hover:bg-[var(--bg-hover)]"
          >
            <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]">
              <BookOpen className="h-4 w-4 text-violet-400" />
              <span>配置本地 Skill 目录</span>
            </div>
            <p className="mt-1.5 text-[12px] text-[var(--text-muted)]">
              自动扫描 ~/.agents/skills、~/.opencode/skills 等目录，也可添加自定义本地路径并通过 / 调用
            </p>
          </button>

          <button
            type="button"
            onClick={onOpenSettings}
            className="group rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-elevated)] p-4 text-left transition-all hover:border-amber-500/50 hover:bg-[var(--bg-hover)]"
          >
            <div className="flex items-center gap-2 text-[13px] font-medium text-[var(--text-primary)]">
              <Settings className="h-4 w-4 text-amber-400" />
              <span>自定义模型地址与 Key</span>
            </div>
            <p className="mt-1.5 text-[12px] text-[var(--text-muted)]">
              支持 OpenAI / DeepSeek / OpenRouter / NewAPI / 本地 Ollama 等任意 OpenAI 兼容端点与连通性测试
            </p>
          </button>
        </div>
      </div>
    </div>
  );
}
