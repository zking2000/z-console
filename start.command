#!/usr/bin/env bash
set -euo pipefail

# z-console macOS 一键启动脚本
# 用法：
#   1. 在 Finder 中直接双击 start.command
#   2. 终端执行：./start.command          （快速启动，已构建时秒开）
#   3. 终端执行：./start.command --build  （重新构建后启动）
#   4. 终端执行：./start.command --dev    （热重载开发模式）

SCRIPT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
cd "$SCRIPT_DIR"

# 确保 Finder 双击启动时也能找到 Homebrew 的 node/npm
export PATH="/opt/homebrew/bin:/usr/local/bin:$PATH"

# 清除 VS Code / Electron 子环境可能继承的变量，避免以纯 Node 模式启动
unset ELECTRON_RUN_AS_NODE

MODE="start"
for arg in "$@"; do
  case "$arg" in
    --build|-b) MODE="build" ;;
    --dev|-d)   MODE="dev" ;;
  esac
done

if ! command -v node >/dev/null 2>&1; then
  echo "[z-console] 未检测到 Node.js，请先安装 Node.js（推荐 Homebrew: brew install node）。"
  exit 1
fi

# 1. 首次使用自动安装依赖
if [ ! -d "$SCRIPT_DIR/node_modules" ]; then
  echo "[z-console] 检测到尚未安装依赖，正在执行 npm install..."
  ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/" \
    npm install --registry=https://registry.npmjs.org --no-audit --no-fund
fi

# 2. 兜底修复 Node 26 下 Electron path.txt 缺失问题
if [ ! -f "$SCRIPT_DIR/node_modules/electron/path.txt" ]; then
  echo "[z-console] 检测到 Electron 二进制未就绪，正在自动修复..."
  ELECTRON_VER="$(node -p "require('./node_modules/electron/package.json').version" 2>/dev/null || true)"
  CACHED_ZIP="$(find "$HOME/Library/Caches/electron" -name "electron-v${ELECTRON_VER}-darwin-*.zip" 2>/dev/null | head -n 1 || true)"
  if [ -n "$CACHED_ZIP" ] && [ -f "$CACHED_ZIP" ]; then
    rm -rf "$SCRIPT_DIR/node_modules/electron/dist"
    mkdir -p "$SCRIPT_DIR/node_modules/electron/dist"
    /usr/bin/unzip -q "$CACHED_ZIP" -d "$SCRIPT_DIR/node_modules/electron/dist"
    printf 'Electron.app/Contents/MacOS/Electron' > "$SCRIPT_DIR/node_modules/electron/path.txt"
  else
    ELECTRON_MIRROR="https://npmmirror.com/mirrors/electron/" \
      node "$SCRIPT_DIR/node_modules/electron/install.js"
  fi
fi

# 3. 开发模式直接前台运行热更新
if [ "$MODE" = "dev" ]; then
  echo "[z-console] 以开发热更新模式启动..."
  exec npm run dev
fi

# 4. 如尚未构建或显式传入 --build，则先构建
if [ "$MODE" = "build" ] || [ ! -f "$SCRIPT_DIR/dist/index.html" ] || [ ! -f "$SCRIPT_DIR/dist-electron/main/index.js" ]; then
  echo "[z-console] 正在构建前端与主进程..."
  npm run build
fi

# 5. 后台独立启动桌面窗口（关闭终端窗口也不会杀掉 z-console）
LOG_FILE="/tmp/z-console.log"
echo "[z-console] 正在启动 z-console 桌面端（日志：${LOG_FILE}）..."
nohup "${SCRIPT_DIR}/node_modules/.bin/electron" "${SCRIPT_DIR}" >"${LOG_FILE}" 2>&1 </dev/null &
disown 2>/dev/null || true
sleep 0.5

echo "[z-console] 已启动！"
