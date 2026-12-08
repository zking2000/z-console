import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { StorageService } from '../src/main/services/storage';

describe('StorageService', () => {
  let tmpDir: string;
  let storage: StorageService;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zconsole-storage-'));
    storage = new StorageService(tmpDir);
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('creates default config and persists custom model profiles', async () => {
    const cfg = await storage.getConfig();
    expect(cfg.profiles.length).toBeGreaterThanOrEqual(3);
    expect(cfg.activeProfileId).toBe(cfg.profiles[0].id);

    const updated = await storage.saveConfig({
      ...cfg,
      profiles: [
        ...cfg.profiles,
        {
          id: 'my-deepseek',
          name: 'DeepSeek Custom',
          baseUrl: 'https://api.deepseek.com/v1',
          apiKey: 'sk-test-123',
          model: 'deepseek-reasoner',
          supportsVision: false,
          supportsTools: true,
          temperature: 0.3,
          maxTokens: 8192,
        },
      ],
      activeProfileId: 'my-deepseek',
    });

    expect(updated.activeProfileId).toBe('my-deepseek');
    const reloaded = await storage.getConfig();
    expect(reloaded.activeProfileId).toBe('my-deepseek');
    expect(reloaded.profiles.some((p) => p.id === 'my-deepseek')).toBe(true);
  });

  it('persists conversations, auto-derives title, supports pinning and deletion', async () => {
    const conv = await storage.createConversation({
      workspacePath: '/tmp/my-app',
    });
    expect(conv.title).toBe('新对话');

    const img = await storage.saveImageFromDataUrl(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=',
      { name: 'error.png', width: 1, height: 1 },
    );

    const { conversation } = await storage.appendMessage(conv.id, {
      id: 'm1',
      role: 'user',
      content: '请帮我看看这个 TypeScript 编译报错截图',
      images: [img],
      createdAt: Date.now(),
    });

    expect(conversation.title).toContain('TypeScript');
    expect(conversation.hasImages).toBe(true);

    // SHA-256 deduplication check
    const img2 = await storage.saveImageFromDataUrl(
      'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+X2dIAAAAASUVORK5CYII=',
    );
    expect(img2.relativePath).toBe(img.relativePath);

    const dataUrl = await storage.getAttachmentDataUrl(img.relativePath);
    expect(dataUrl).toMatch(/^data:image\/png;base64,/);

    await storage.updateConversationMeta(conv.id, { pinned: true });
    const list = await storage.listConversations();
    expect(list).toHaveLength(1);
    expect(list[0].pinned).toBe(true);

    const md = storage.formatConversationAsMarkdown(conversation);
    expect(md).toContain('error.png');
    expect(md).toContain('TypeScript');

    expect(await storage.deleteConversation(conv.id)).toBe(true);
    expect(await storage.listConversations()).toHaveLength(0);
  });
});
