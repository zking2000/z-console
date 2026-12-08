# z-console

面向 macOS 的 Codex 风格桌面 AI Coding Console —— 专为解决终端 / VS Code Agent（如 `opencode`、`pi`）无法直接粘贴报错截图的痛点而设计。

## 核心能力

- **零阻力报错贴图与截屏**：
  - 在窗口或输入框任意位置按 `Cmd+V` 直接粘贴剪贴板截图（支持 macOS `Cmd+Ctrl+Shift+4`、Finder 图片与拖拽上传）。
  - 内置 `Cmd+Shift+S` / 顶部「截屏报错」按钮，直接调用 macOS `screencapture -i` 框选报错区域并自动贴入对话。
  - 默认保留 Retina 原始清晰度，确保报错堆栈小字清晰可读；支持点击缩略图进入可缩放 Lightbox 大图查看。
- **自定义模型地址（OpenAI 兼容协议）**：
  - 支持配置多套模型档案（自定义 `Base URL`、`API Key`、`Model ID`、`Temperature`、`Max Tokens`、自定义 HTTP Headers 与附加 System Prompt）。
  - 兼容 OpenAI、DeepSeek、OpenRouter、NewAPI/OneAPI、本地 Ollama / vLLM 等端点，支持「一键测试连通性」并自动拉取 `/models` 列表。
  - 支持流式输出、深度思考推理块（`reasoning_content` 与 `<think>` 标签）以及多模态 `image_url` 输入。
- **本地持久化历史记录**：
  - 自动保存全部对话与截图到本地应用目录（`~/Library/Application Support/z-console/z-console-data/`），图片按 SHA-256 去重存储，支持搜索、置顶、重命名、删除与一键导出 Markdown。
- **本地磁盘与 Skills 管理**：
  - 支持自由切换本地项目工作区目录，右侧文件树支持预览与 `@` 快速引用文件上下文。
  - 自动发现本地 `~/.agents/skills`、`~/.claude/skills`、`~/.opencode/skills`、`~/.pi/skills` 及项目内 `.agents/skills` 中的 `SKILL.md`，也支持添加任意自定义本地磁盘目录、在线编辑或新建 `SKILL.md`。
  - 在输入框输入 `/` 即可键盘检索并调用本地 Skill，或在右侧面板勾选为当前会话常驻 Skill。
- **Codex 风格 Coding Agent 模式**：
  - 内置 `read_file`、`write_file`、`edit_file`、`list_directory`、`find_files`、`grep_search`、`run_command`、`read_skill` 完整工具集，修改文件自动渲染彩色 Unified Diff。
  - 提供三种权限模式：`询问`（读操作自动执行，写文件与终端命令弹出 Diff/命令审批卡片）、`自动`（全自动 Agent）、`对话`（纯多模态问答）。

## 开发与运行

```bash
# 一键启动（也支持在 Finder 中直接双击 start.command）
./start.command

# 重新构建后启动 / 热重载开发模式
./start.command --build
./start.command --dev

# 安装依赖
npm install

# 开发模式启动 macOS 桌面应用（支持热更新）
npm run dev

# 类型检查与单元测试
npm run typecheck
npm test

# 生产构建并启动
npm start

# 打包 macOS .app / .dmg
npm run package:mac
```

## 常用快捷键（macOS）

| 快捷键 | 功能 |
| --- | --- |
| `Cmd+V` | 直接粘贴剪贴板截图到当前对话 |
| `Cmd+Shift+S` | 调用 macOS 区域截屏并直接贴入输入框 |
| `Cmd+N` | 新建对话 |
| `Cmd+B` | 展开 / 收起左侧历史记录栏 |
| `Cmd+\` | 展开 / 收起右侧 Skills 与文件面板 |
| `Cmd+,` | 打开模型地址与偏好设置 |
| `Esc` | 停止当前生成 / 关闭弹窗 |
