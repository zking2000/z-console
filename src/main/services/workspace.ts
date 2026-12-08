import { spawn } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { createTwoFilesPatch } from 'diff';
import type { FileAttachment, FileTreeNode } from '@shared/types';

export const IGNORED_WORKSPACE_DIRS = new Set([
  '.git',
  'node_modules',
  'dist',
  'dist-electron',
  'build',
  '.next',
  '.nuxt',
  '.turbo',
  '.cache',
  'coverage',
  'release',
  'target',
  '__pycache__',
  '.venv',
  'venv',
]);

export function resolveSafeWorkspacePath(
  workspacePath: string,
  requestedPath: string,
): string {
  const root = path.resolve(workspacePath);
  const resolved = path.isAbsolute(requestedPath)
    ? path.resolve(requestedPath)
    : path.resolve(root, requestedPath);

  const rel = path.relative(root, resolved);
  if (rel.startsWith('..') || path.isAbsolute(rel)) {
    throw new Error(
      `Path "${requestedPath}" is outside active workspace "${root}"`,
    );
  }
  return resolved;
}

export async function listWorkspaceTree(
  workspacePath: string,
  maxDepth = 3,
): Promise<FileTreeNode[]> {
  const root = path.resolve(workspacePath);

  async function walk(dir: string, depth: number): Promise<FileTreeNode[]> {
    if (depth > maxDepth) return [];
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return [];
    }

    const sorted = entries
      .filter((e) => !IGNORED_WORKSPACE_DIRS.has(e.name) && e.name !== '.DS_Store')
      .sort((a, b) => {
        if (a.isDirectory() !== b.isDirectory()) return a.isDirectory() ? -1 : 1;
        return a.name.localeCompare(b.name);
      });

    const nodes: FileTreeNode[] = [];
    for (const entry of sorted.slice(0, 200)) {
      const fullPath = path.join(dir, entry.name);
      const relativePath = path.relative(root, fullPath);
      if (entry.isDirectory()) {
        const children = depth < maxDepth ? await walk(fullPath, depth + 1) : [];
        nodes.push({
          name: entry.name,
          path: fullPath,
          relativePath,
          isDirectory: true,
          children,
        });
      } else if (entry.isFile()) {
        let size: number | undefined;
        try {
          const stat = await fs.stat(fullPath);
          size = stat.size;
        } catch {
          // ignore
        }
        nodes.push({
          name: entry.name,
          path: fullPath,
          relativePath,
          isDirectory: false,
          size,
        });
      }
    }
    return nodes;
  }

  return walk(root, 0);
}

export async function searchWorkspaceFiles(
  workspacePath: string,
  query: string,
  limit = 40,
): Promise<FileAttachment[]> {
  const root = path.resolve(workspacePath);
  const q = query.trim().toLowerCase();
  const matches: Array<{ score: number; item: FileAttachment }> = [];
  let visited = 0;
  const maxVisited = 6000;

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 8 || visited >= maxVisited) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (visited >= maxVisited) break;
      if (IGNORED_WORKSPACE_DIRS.has(entry.name) || entry.name === '.DS_Store') {
        continue;
      }
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        visited++;
        const relativePath = path.relative(root, fullPath);
        const lowerRel = relativePath.toLowerCase();
        const lowerName = entry.name.toLowerCase();

        let score = 0;
        if (!q) {
          score = 1;
        } else if (lowerName === q) {
          score = 100;
        } else if (lowerName.startsWith(q)) {
          score = 80;
        } else if (lowerName.includes(q)) {
          score = 60;
        } else if (lowerRel.includes(q)) {
          score = 40;
        } else {
          // subsequence fuzzy check
          let qi = 0;
          for (let i = 0; i < lowerRel.length && qi < q.length; i++) {
            if (lowerRel[i] === q[qi]) qi++;
          }
          if (qi === q.length) score = 20;
        }

        if (score > 0) {
          let size = 0;
          try {
            const st = await fs.stat(fullPath);
            size = st.size;
          } catch {
            // ignore
          }
          matches.push({
            score,
            item: {
              id: `file_${crypto.createHash('sha1').update(fullPath).digest('hex').slice(0, 10)}`,
              path: fullPath,
              relativePath,
              name: entry.name,
              size,
            },
          });
        }
      }
    }
  }

  await walk(root, 0);

  return matches
    .sort((a, b) => b.score - a.score || a.item.relativePath.length - b.item.relativePath.length)
    .slice(0, limit)
    .map((m) => m.item);
}

export async function readFileWithLines(
  workspacePath: string,
  targetPath: string,
  startLine?: number,
  endLine?: number,
): Promise<{ content: string; totalLines: number; resolvedPath: string }> {
  const resolved = resolveSafeWorkspacePath(workspacePath, targetPath);
  const raw = await fs.readFile(resolved, 'utf8');
  const lines = raw.replace(/\r\n/g, '\n').split('\n');
  const totalLines = lines.length;
  const start = Math.max(1, startLine ?? 1);
  const end = Math.min(totalLines, endLine ?? Math.min(totalLines, start + 499));
  const slice = lines.slice(start - 1, end);
  const numbered = slice.map((l, idx) => `${start + idx}: ${l}`).join('\n');
  const suffix =
    end < totalLines
      ? `\n\n[Truncated: showing lines ${start}-${end} of ${totalLines}]`
      : '';
  return {
    content: numbered + suffix,
    totalLines,
    resolvedPath: resolved,
  };
}

export async function readLocalFilePreview(
  filePath: string,
  maxBytes = 64 * 1024,
): Promise<{ content: string; truncated: boolean; size: number }> {
  const resolved = path.resolve(filePath);
  const stat = await fs.stat(resolved);
  const handle = await fs.open(resolved, 'r');
  try {
    const readLen = Math.min(stat.size, maxBytes);
    const buf = Buffer.alloc(readLen);
    await handle.read(buf, 0, readLen, 0);
    return {
      content: buf.toString('utf8'),
      truncated: stat.size > maxBytes,
      size: stat.size,
    };
  } finally {
    await handle.close();
  }
}

export async function previewWriteFileDiff(
  workspacePath: string,
  targetPath: string,
  newContent: string,
): Promise<{ resolvedPath: string; relativePath: string; diff: string; existed: boolean }> {
  const resolved = resolveSafeWorkspacePath(workspacePath, targetPath);
  const relativePath = path.relative(path.resolve(workspacePath), resolved);
  let oldContent = '';
  let existed = false;
  try {
    oldContent = await fs.readFile(resolved, 'utf8');
    existed = true;
  } catch {
    oldContent = '';
  }
  const diff = createTwoFilesPatch(
    `a/${relativePath}`,
    `b/${relativePath}`,
    oldContent,
    newContent,
    existed ? 'before' : 'new file',
    'after',
    { context: 3 },
  );
  return { resolvedPath: resolved, relativePath, diff, existed };
}

export async function writeFileWithDiff(
  workspacePath: string,
  targetPath: string,
  newContent: string,
): Promise<{ resolvedPath: string; relativePath: string; diff: string }> {
  const preview = await previewWriteFileDiff(workspacePath, targetPath, newContent);
  await fs.mkdir(path.dirname(preview.resolvedPath), { recursive: true });
  await fs.writeFile(preview.resolvedPath, newContent, 'utf8');
  return {
    resolvedPath: preview.resolvedPath,
    relativePath: preview.relativePath,
    diff: preview.diff,
  };
}

export async function previewEditFileDiff(
  workspacePath: string,
  targetPath: string,
  target: string,
  replacement: string,
  replaceAll = false,
): Promise<{
  resolvedPath: string;
  relativePath: string;
  newContent: string;
  diff: string;
  occurrences: number;
}> {
  const resolved = resolveSafeWorkspacePath(workspacePath, targetPath);
  const relativePath = path.relative(path.resolve(workspacePath), resolved);
  const oldContent = await fs.readFile(resolved, 'utf8');

  if (!target) {
    throw new Error('edit_file requires a non-empty target string');
  }

  const occurrences = oldContent.split(target).length - 1;
  if (occurrences === 0) {
    throw new Error(`Target snippet not found in ${relativePath}`);
  }
  if (occurrences > 1 && !replaceAll) {
    throw new Error(
      `Target snippet matched ${occurrences} times in ${relativePath}. Provide more surrounding context or set replace_all=true.`,
    );
  }

  const newContent = replaceAll
    ? oldContent.split(target).join(replacement)
    : oldContent.replace(target, replacement);

  const diff = createTwoFilesPatch(
    `a/${relativePath}`,
    `b/${relativePath}`,
    oldContent,
    newContent,
    'before',
    'after',
    { context: 3 },
  );

  return {
    resolvedPath: resolved,
    relativePath,
    newContent,
    diff,
    occurrences,
  };
}

export async function editFileWithDiff(
  workspacePath: string,
  targetPath: string,
  target: string,
  replacement: string,
  replaceAll = false,
): Promise<{ resolvedPath: string; relativePath: string; diff: string; occurrences: number }> {
  const preview = await previewEditFileDiff(
    workspacePath,
    targetPath,
    target,
    replacement,
    replaceAll,
  );
  await fs.writeFile(preview.resolvedPath, preview.newContent, 'utf8');
  return {
    resolvedPath: preview.resolvedPath,
    relativePath: preview.relativePath,
    diff: preview.diff,
    occurrences: preview.occurrences,
  };
}

export async function grepSearch(
  workspacePath: string,
  pattern: string,
  subpath?: string,
  maxMatches = 80,
): Promise<string> {
  const baseDir = subpath
    ? resolveSafeWorkspacePath(workspacePath, subpath)
    : path.resolve(workspacePath);
  const root = path.resolve(workspacePath);

  let regex: RegExp;
  try {
    regex = new RegExp(pattern, 'i');
  } catch {
    regex = new RegExp(pattern.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'i');
  }

  const results: string[] = [];
  let scannedFiles = 0;

  async function walk(dir: string, depth: number): Promise<void> {
    if (depth > 8 || results.length >= maxMatches || scannedFiles > 2500) return;
    let entries;
    try {
      entries = await fs.readdir(dir, { withFileTypes: true });
    } catch {
      return;
    }

    for (const entry of entries) {
      if (results.length >= maxMatches || scannedFiles > 2500) break;
      if (IGNORED_WORKSPACE_DIRS.has(entry.name)) continue;
      const fullPath = path.join(dir, entry.name);
      if (entry.isDirectory()) {
        await walk(fullPath, depth + 1);
      } else if (entry.isFile()) {
        scannedFiles++;
        try {
          const stat = await fs.stat(fullPath);
          if (stat.size > 512 * 1024) continue;
          const buf = await fs.readFile(fullPath);
          // Skip likely binary files
          if (buf.subarray(0, 512).includes(0)) continue;
          const lines = buf.toString('utf8').split(/\r?\n/);
          const rel = path.relative(root, fullPath);
          for (let idx = 0; idx < lines.length; idx++) {
            if (regex.test(lines[idx])) {
              results.push(`${rel}:${idx + 1}: ${lines[idx].slice(0, 240)}`);
              if (results.length >= maxMatches) break;
            }
          }
        } catch {
          // ignore unreadable files
        }
      }
    }
  }

  const stat = await fs.stat(baseDir);
  if (stat.isFile()) {
    const content = await fs.readFile(baseDir, 'utf8');
    const rel = path.relative(root, baseDir);
    content.split(/\r?\n/).forEach((line, idx) => {
      if (results.length < maxMatches && regex.test(line)) {
        results.push(`${rel}:${idx + 1}: ${line.slice(0, 240)}`);
      }
    });
  } else {
    await walk(baseDir, 0);
  }

  if (results.length === 0) {
    return `No matches found for "${pattern}".`;
  }
  const suffix =
    results.length >= maxMatches ? `\n[Showing first ${maxMatches} matches]` : '';
  return results.join('\n') + suffix;
}

export async function runShellCommand(opts: {
  command: string;
  cwd: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  onChunk?: (chunk: string) => void;
}): Promise<{ exitCode: number; output: string; timedOut: boolean; aborted: boolean }> {
  const timeoutMs = opts.timeoutMs ?? 60_000;
  const maxOutputBytes = 48 * 1024;

  return new Promise((resolve) => {
    const shell = process.platform === 'darwin' ? '/bin/zsh' : '/bin/sh';
    const child = spawn(shell, ['-lc', opts.command], {
      cwd: opts.cwd,
      detached: true,
      env: {
        ...process.env,
        TERM: 'dumb',
        FORCE_COLOR: '0',
      },
    });

    let output = '';
    let truncated = false;
    let timedOut = false;
    let aborted = false;

    const killGroup = () => {
      if (child.pid) {
        try {
          process.kill(-child.pid, 'SIGKILL');
        } catch {
          try {
            child.kill('SIGKILL');
          } catch {
            // already exited
          }
        }
      }
    };

    const append = (buf: Buffer) => {
      const text = buf.toString('utf8');
      opts.onChunk?.(text);
      if (output.length < maxOutputBytes) {
        output += text.slice(0, maxOutputBytes - output.length);
      } else {
        truncated = true;
      }
    };

    child.stdout?.on('data', append);
    child.stderr?.on('data', append);

    const timer = setTimeout(() => {
      timedOut = true;
      killGroup();
    }, timeoutMs);

    const onAbort = () => {
      aborted = true;
      killGroup();
    };
    opts.signal?.addEventListener('abort', onAbort, { once: true });

    child.on('error', (err) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onAbort);
      resolve({
        exitCode: 1,
        output: `Failed to execute command: ${err.message}`,
        timedOut,
        aborted,
      });
    });

    child.on('close', (code) => {
      clearTimeout(timer);
      opts.signal?.removeEventListener('abort', onAbort);
      let finalOutput = output.trimEnd();
      if (truncated) {
        finalOutput += '\n[Output truncated at 48KB]';
      }
      if (timedOut) {
        finalOutput += `\n[Command timed out after ${Math.round(timeoutMs / 1000)}s]`;
      }
      if (aborted) {
        finalOutput += '\n[Command aborted by user]';
      }
      resolve({
        exitCode: code ?? (timedOut || aborted ? 124 : 0),
        output: finalOutput || '(no output)',
        timedOut,
        aborted,
      });
    });
  });
}
