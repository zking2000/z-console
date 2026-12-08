import { contextBridge, ipcRenderer } from 'electron';
import { IPC } from '@shared/ipc';
import type { AgentEvent, ZConsoleAPI } from '@shared/types';

const api: ZConsoleAPI = {
  getConfig: () => ipcRenderer.invoke(IPC.CONFIG_GET),
  saveConfig: (config) => ipcRenderer.invoke(IPC.CONFIG_SAVE, config),
  testModelConnection: (profile) => ipcRenderer.invoke(IPC.MODEL_TEST, profile),

  listConversations: () => ipcRenderer.invoke(IPC.CONV_LIST),
  getConversation: (id) => ipcRenderer.invoke(IPC.CONV_GET, id),
  createConversation: (opts) => ipcRenderer.invoke(IPC.CONV_CREATE, opts),
  updateConversationMeta: (id, patch) =>
    ipcRenderer.invoke(IPC.CONV_UPDATE_META, id, patch),
  deleteConversation: (id) => ipcRenderer.invoke(IPC.CONV_DELETE, id),
  exportConversationMarkdown: (id) =>
    ipcRenderer.invoke(IPC.CONV_EXPORT_MD, id),

  saveImageFromBase64: (payload) =>
    ipcRenderer.invoke(IPC.ATTACH_SAVE_BASE64, payload),
  readClipboardImage: () => ipcRenderer.invoke(IPC.ATTACH_READ_CLIPBOARD),
  captureScreenRegion: () => ipcRenderer.invoke(IPC.ATTACH_CAPTURE_SCREEN),
  pickImageFiles: () => ipcRenderer.invoke(IPC.ATTACH_PICK_IMAGES),
  getAttachmentDataUrl: (relativePath) =>
    ipcRenderer.invoke(IPC.ATTACH_GET_DATA_URL, relativePath),

  pickDirectory: (title) => ipcRenderer.invoke(IPC.FS_PICK_DIRECTORY, title),
  listWorkspaceTree: (workspacePath, maxDepth) =>
    ipcRenderer.invoke(IPC.FS_LIST_TREE, workspacePath, maxDepth),
  searchWorkspaceFiles: (workspacePath, query) =>
    ipcRenderer.invoke(IPC.FS_SEARCH_FILES, workspacePath, query),
  readLocalFilePreview: (filePath, maxBytes) =>
    ipcRenderer.invoke(IPC.FS_READ_PREVIEW, filePath, maxBytes),
  revealInFinder: (targetPath) =>
    ipcRenderer.invoke(IPC.FS_REVEAL_FINDER, targetPath),

  scanSkills: (workspacePath) =>
    ipcRenderer.invoke(IPC.SKILLS_SCAN, workspacePath),
  createLocalSkill: (payload) => ipcRenderer.invoke(IPC.SKILLS_CREATE, payload),
  updateLocalSkill: (filePath, content) =>
    ipcRenderer.invoke(IPC.SKILLS_UPDATE, filePath, content),

  sendMessage: (payload) => ipcRenderer.invoke(IPC.AGENT_SEND, payload),
  abortGeneration: (conversationId) =>
    ipcRenderer.invoke(IPC.AGENT_ABORT, conversationId),
  respondToolApproval: (decision) =>
    ipcRenderer.invoke(IPC.AGENT_APPROVAL, decision),
  onAgentEvent: (listener) => {
    const handler = (_event: Electron.IpcRendererEvent, data: AgentEvent) => {
      listener(data);
    };
    ipcRenderer.on(IPC.AGENT_EVENT, handler);
    return () => {
      ipcRenderer.removeListener(IPC.AGENT_EVENT, handler);
    };
  },

  getAppInfo: () => ipcRenderer.invoke(IPC.APP_INFO),
};

contextBridge.exposeInMainWorld('zconsole', api);
