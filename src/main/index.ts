import { execFile } from 'node:child_process';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { promisify } from 'node:util';
import {
  app,
  BrowserWindow,
  clipboard,
  dialog,
  ipcMain,
  Menu,
  nativeImage,
  protocol,
  shell,
} from 'electron';
import { IPC } from '@shared/ipc';
import type {
  AgentEvent,
  AppConfig,
  ApprovalDecision,
  ImageAttachment,
  ModelProfile,
  SendMessagePayload,
} from '@shared/types';
import { AgentService } from './services/agent';
import { testOpenAIConnection } from './services/openai-client';
import { SkillsService } from './services/skills';
import { mimeFromExt, StorageService } from './services/storage';
import {
  listWorkspaceTree,
  readLocalFilePreview,
  searchWorkspaceFiles,
} from './services/workspace';

const execFileAsync = promisify(execFile);

// Register custom scheme for fast, zero-base64-IPC rendering of saved screenshots
protocol.registerSchemesAsPrivileged([
  {
    scheme: 'zmedia',
    privileges: {
      secure: true,
      standard: true,
      supportFetchAPI: true,
      corsEnabled: true,
    },
  },
]);

let mainWindow: BrowserWindow | null = null;
let storage: StorageService;
let skillsService: SkillsService;
let agentService: AgentService;

function sendAgentEvent(event: AgentEvent): void {
  if (mainWindow && !mainWindow.isDestroyed()) {
    mainWindow.webContents.send(IPC.AGENT_EVENT, event);
  }
}

async function captureMacScreenRegion(): Promise<ImageAttachment | null> {
  if (process.platform !== 'darwin') {
    return null;
  }
  const tmpFile = path.join(
    os.tmpdir(),
    `zconsole-capture-${Date.now()}-${Math.random().toString(36).slice(2, 7)}.png`,
  );
  try {
    // -i interactive selection, -r do not add drop shadow
    await execFileAsync('/usr/sbin/screencapture', ['-i', '-r', tmpFile]);
    const buf = await fs.readFile(tmpFile);
    if (buf.byteLength === 0) return null;
    const img = nativeImage.createFromBuffer(buf);
    const size = img.getSize();
    return await storage.saveImageBuffer(buf, 'image/png', {
      name: `capture-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.png`,
      width: size.width,
      height: size.height,
    });
  } catch {
    // User pressed Escape to cancel screenshot
    return null;
  } finally {
    await fs.unlink(tmpFile).catch(() => {});
  }
}

function buildMacMenu(): void {
  const isMac = process.platform === 'darwin';
  const template: Electron.MenuItemConstructorOptions[] = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [
              { role: 'about' as const },
              { type: 'separator' as const },
              { role: 'services' as const },
              { type: 'separator' as const },
              { role: 'hide' as const },
              { role: 'hideOthers' as const },
              { role: 'unhide' as const },
              { type: 'separator' as const },
              { role: 'quit' as const },
            ],
          },
        ]
      : []),
    {
      label: 'Edit',
      submenu: [
        { role: 'undo' },
        { role: 'redo' },
        { type: 'separator' },
        { role: 'cut' },
        { role: 'copy' },
        { role: 'paste' },
        { role: 'selectAll' },
      ],
    },
    {
      label: 'View',
      submenu: [
        { role: 'reload' },
        { role: 'forceReload' },
        { role: 'toggleDevTools' },
        { type: 'separator' },
        { role: 'resetZoom' },
        { role: 'zoomIn' },
        { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
      ],
    },
    {
      label: 'Window',
      submenu: [{ role: 'minimize' }, { role: 'zoom' }, { role: 'close' }],
    },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function registerIpcHandlers(): void {
  // Config & Models
  ipcMain.handle(IPC.CONFIG_GET, () => storage.getConfig());
  ipcMain.handle(IPC.CONFIG_SAVE, (_e, cfg: AppConfig) => storage.saveConfig(cfg));
  ipcMain.handle(IPC.MODEL_TEST, (_e, profile: ModelProfile) =>
    testOpenAIConnection(profile),
  );

  // Conversations
  ipcMain.handle(IPC.CONV_LIST, () => storage.listConversations());
  ipcMain.handle(IPC.CONV_GET, (_e, id: string) => storage.getConversation(id));
  ipcMain.handle(IPC.CONV_CREATE, (_e, opts) => storage.createConversation(opts));
  ipcMain.handle(IPC.CONV_UPDATE_META, async (_e, id: string, patch) => {
    if (patch?.workspacePath) {
      await storage.recordRecentWorkspace(patch.workspacePath);
    }
    return storage.updateConversationMeta(id, patch);
  });
  ipcMain.handle(IPC.CONV_DELETE, (_e, id: string) => {
    agentService.abort(id);
    return storage.deleteConversation(id);
  });
  ipcMain.handle(IPC.CONV_EXPORT_MD, async (_e, id: string) => {
    const conv = await storage.getConversation(id);
    if (!conv) return {};
    const md = storage.formatConversationAsMarkdown(conv);
    const safeName = conv.title.replace(/[/\\?%*:|"<>]/g, '-').slice(0, 60) || 'conversation';
    const result = await dialog.showSaveDialog({
      title: '导出对话记录为 Markdown',
      defaultPath: path.join(os.homedir(), 'Desktop', `${safeName}.md`),
      filters: [{ name: 'Markdown', extensions: ['md'] }],
    });
    if (result.canceled || !result.filePath) return {};
    await fs.writeFile(result.filePath, md, 'utf8');
    return { savedPath: result.filePath };
  });

  // Attachments & Screenshots
  ipcMain.handle(
    IPC.ATTACH_SAVE_BASE64,
    (
      _e,
      payload: {
        dataUrl: string;
        name?: string;
        width?: number;
        height?: number;
      },
    ) =>
      storage.saveImageFromDataUrl(payload.dataUrl, {
        name: payload.name,
        width: payload.width,
        height: payload.height,
      }),
  );

  ipcMain.handle(IPC.ATTACH_READ_CLIPBOARD, async () => {
    const img = clipboard.readImage();
    if (img.isEmpty()) return null;
    const pngBuf = img.toPNG();
    if (pngBuf.byteLength === 0) return null;
    const size = img.getSize();
    return storage.saveImageBuffer(pngBuf, 'image/png', {
      name: `clipboard-${new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19)}.png`,
      width: size.width,
      height: size.height,
    });
  });

  ipcMain.handle(IPC.ATTACH_CAPTURE_SCREEN, () => captureMacScreenRegion());

  ipcMain.handle(IPC.ATTACH_PICK_IMAGES, async () => {
    const res = await dialog.showOpenDialog({
      title: '选择截图或图片',
      properties: ['openFile', 'multiSelections'],
      filters: [
        {
          name: 'Images',
          extensions: ['png', 'jpg', 'jpeg', 'webp', 'gif', 'bmp'],
        },
      ],
    });
    if (res.canceled || res.filePaths.length === 0) return [];
    const attachments: ImageAttachment[] = [];
    for (const filePath of res.filePaths) {
      const buf = await fs.readFile(filePath);
      const img = nativeImage.createFromBuffer(buf);
      const size = img.isEmpty() ? { width: undefined, height: undefined } : img.getSize();
      const saved = await storage.saveImageBuffer(buf, mimeFromExt(filePath), {
        name: path.basename(filePath),
        width: size.width,
        height: size.height,
      });
      attachments.push(saved);
    }
    return attachments;
  });

  ipcMain.handle(IPC.ATTACH_GET_DATA_URL, (_e, relativePath: string) =>
    storage.getAttachmentDataUrl(relativePath),
  );

  // Workspace & Local Files
  ipcMain.handle(IPC.FS_PICK_DIRECTORY, async (_e, title?: string) => {
    const res = await dialog.showOpenDialog({
      title: title || '选择本地目录',
      properties: ['openDirectory', 'createDirectory'],
    });
    if (res.canceled || res.filePaths.length === 0) return null;
    return res.filePaths[0];
  });

  ipcMain.handle(IPC.FS_LIST_TREE, (_e, workspacePath: string, maxDepth?: number) =>
    listWorkspaceTree(workspacePath, maxDepth),
  );

  ipcMain.handle(IPC.FS_SEARCH_FILES, (_e, workspacePath: string, query: string) =>
    searchWorkspaceFiles(workspacePath, query),
  );

  ipcMain.handle(IPC.FS_READ_PREVIEW, (_e, filePath: string, maxBytes?: number) =>
    readLocalFilePreview(filePath, maxBytes),
  );

  ipcMain.handle(IPC.FS_REVEAL_FINDER, (_e, targetPath: string) => {
    shell.showItemInFolder(targetPath);
  });

  // Local Skills
  ipcMain.handle(IPC.SKILLS_SCAN, async (_e, workspacePath?: string) => {
    const cfg = await storage.getConfig();
    return skillsService.scanSkills({
      configuredDirs: cfg.skillDirectories,
      workspacePath,
      autoDetect: cfg.autoDetectCommonSkills,
    });
  });

  ipcMain.handle(
    IPC.SKILLS_CREATE,
    (_e, payload: { directory: string; name: string; description: string; body: string }) =>
      skillsService.createSkill(payload),
  );

  ipcMain.handle(IPC.SKILLS_UPDATE, (_e, filePath: string, content: string) =>
    skillsService.updateSkill(filePath, content),
  );

  // Agent
  ipcMain.handle(IPC.AGENT_SEND, (_e, payload: SendMessagePayload) => {
    // Fire and stream asynchronously; return immediately once started
    void agentService.sendMessage(payload);
  });
  ipcMain.handle(IPC.AGENT_ABORT, (_e, conversationId: string) => {
    agentService.abort(conversationId);
  });
  ipcMain.handle(IPC.AGENT_APPROVAL, (_e, decision: ApprovalDecision) => {
    agentService.respondApproval(decision);
  });

  // App info
  ipcMain.handle(IPC.APP_INFO, () => ({
    version: app.getVersion(),
    userDataDir: storage.baseDir,
    platform: process.platform,
    homeDir: os.homedir(),
  }));
}

async function createWindow(): Promise<void> {
  const isMac = process.platform === 'darwin';
  mainWindow = new BrowserWindow({
    width: 1360,
    height: 880,
    minWidth: 960,
    minHeight: 620,
    title: 'z-console',
    backgroundColor: '#0d0e11',
    titleBarStyle: isMac ? 'hiddenInset' : 'default',
    trafficLightPosition: isMac ? { x: 16, y: 15 } : undefined,
    vibrancy: isMac ? 'under-window' : undefined,
    visualEffectState: isMac ? 'active' : undefined,
    webPreferences: {
      preload: path.join(__dirname, '../preload/index.js'),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: false,
    },
  });

  mainWindow.webContents.setWindowOpenHandler(({ url }) => {
    if (url.startsWith('http://') || url.startsWith('https://')) {
      void shell.openExternal(url);
    }
    return { action: 'deny' };
  });

  const devUrl = process.env.VITE_DEV_SERVER_URL;
  if (devUrl) {
    await mainWindow.loadURL(devUrl);
  } else {
    await mainWindow.loadFile(path.join(__dirname, '../../dist/index.html'));
  }

  mainWindow.on('closed', () => {
    mainWindow = null;
  });
}

app.setName('z-console');

app.whenReady().then(async () => {
  const userDataDir = path.join(app.getPath('userData'), 'z-console-data');
  storage = new StorageService(userDataDir);
  await storage.ensureDirs();
  skillsService = new SkillsService();
  agentService = new AgentService({
    storage,
    skills: skillsService,
    emit: sendAgentEvent,
  });

  // Serve persisted screenshots via zmedia://attachments/<file>
  protocol.handle('zmedia', async (request) => {
    try {
      const url = new URL(request.url);
      const fileName = path.basename(decodeURIComponent(url.pathname));
      const fullPath = storage.resolveAttachmentPath(fileName);
      const buf = await fs.readFile(fullPath);
      return new Response(buf, {
        status: 200,
        headers: {
          'Content-Type': mimeFromExt(fullPath),
          'Cache-Control': 'public, max-age=31536000, immutable',
        },
      });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });

  buildMacMenu();
  registerIpcHandlers();
  await createWindow();

  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) {
      void createWindow();
    }
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') {
    app.quit();
  }
});
