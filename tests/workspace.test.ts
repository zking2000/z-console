import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  editFileWithDiff,
  grepSearch,
  readFileWithLines,
  resolveSafeWorkspacePath,
  runShellCommand,
  searchWorkspaceFiles,
  writeFileWithDiff,
} from '../src/main/services/workspace';

describe('workspace tools', () => {
  let workspaceDir: string;

  beforeEach(async () => {
    workspaceDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zconsole-ws-'));
  });

  afterEach(async () => {
    await fs.rm(workspaceDir, { recursive: true, force: true });
  });

  it('blocks path traversal outside active workspace', () => {
    expect(() =>
      resolveSafeWorkspacePath(workspaceDir, '../../etc/passwd'),
    ).toThrow(/outside active workspace/i);
    expect(resolveSafeWorkspacePath(workspaceDir, 'src/index.ts')).toBe(
      path.join(workspaceDir, 'src/index.ts'),
    );
  });

  it('writes, reads, edits with unified diff, and searches files', async () => {
    const writeRes = await writeFileWithDiff(
      workspaceDir,
      'src/app.ts',
      'export const version = 1;\nexport const name = "z-console";\n',
    );
    expect(writeRes.diff).toContain('+export const version = 1;');

    const readRes = await readFileWithLines(workspaceDir, 'src/app.ts', 1, 2);
    expect(readRes.content).toContain('1: export const version = 1;');

    const editRes = await editFileWithDiff(
      workspaceDir,
      'src/app.ts',
      'export const version = 1;',
      'export const version = 2;',
    );
    expect(editRes.occurrences).toBe(1);
    expect(editRes.diff).toContain('-export const version = 1;');
    expect(editRes.diff).toContain('+export const version = 2;');

    const found = await searchWorkspaceFiles(workspaceDir, 'app.ts');
    expect(found).toHaveLength(1);
    expect(found[0].relativePath).toBe('src/app.ts');

    const grep = await grepSearch(workspaceDir, 'z-console');
    expect(grep).toContain('src/app.ts:2:');
  });

  it('runs shell commands inside workspace', async () => {
    const res = await runShellCommand({
      command: 'echo "hello z-console"',
      cwd: workspaceDir,
      timeoutMs: 5000,
    });
    expect(res.exitCode).toBe(0);
    expect(res.output).toContain('hello z-console');
  });
});
