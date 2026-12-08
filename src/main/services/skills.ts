import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import type { LocalSkill } from '@shared/types';

export interface ParsedSkillDocument {
  name: string;
  description: string;
  tags: string[];
  body: string;
}

/**
 * Parses SKILL.md YAML frontmatter + markdown body with support for
 * quoted strings, folded/literal multiline blocks, and list tags.
 */
export function parseSkillMarkdown(
  raw: string,
  fallbackName: string,
): ParsedSkillDocument {
  const normalized = raw.replace(/\r\n/g, '\n');
  const fmMatch = /^---\n([\s\S]*?)\n---\n?([\s\S]*)$/.exec(normalized);

  if (!fmMatch) {
    const firstHeading = /^#\s+(.+)$/m.exec(normalized)?.[1]?.trim();
    const firstParagraph = normalized
      .split('\n')
      .map((l) => l.trim())
      .find((l) => l && !l.startsWith('#'));
    return {
      name: firstHeading || fallbackName,
      description: firstParagraph ? firstParagraph.slice(0, 200) : 'Local skill instructions',
      tags: [],
      body: normalized.trim(),
    };
  }

  const frontmatter = fmMatch[1];
  const body = fmMatch[2].trim();
  const fields: Record<string, string> = {};
  const tags: string[] = [];

  const lines = frontmatter.split('\n');
  let i = 0;
  while (i < lines.length) {
    const line = lines[i];
    const keyMatch = /^([a-zA-Z0-9_-]+):\s*(.*)$/.exec(line);
    if (!keyMatch) {
      i++;
      continue;
    }
    const key = keyMatch[1].toLowerCase();
    const val = keyMatch[2].trim();

    if (val === '|' || val === '>' || val === '|-' || val === '>-') {
      const blockLines: string[] = [];
      i++;
      while (i < lines.length && (/^\s+/.test(lines[i]) || lines[i].trim() === '')) {
        blockLines.push(lines[i].replace(/^\s{2}/, ''));
        i++;
      }
      fields[key] = blockLines.join(val.startsWith('>') ? ' ' : '\n').trim();
      continue;
    }

    if (key === 'tags' || key === 'triggers') {
      if (val.startsWith('[') && val.endsWith(']')) {
        val
          .slice(1, -1)
          .split(',')
          .map((t) => t.trim().replace(/^['"]|['"]$/g, ''))
          .filter(Boolean)
          .forEach((t) => tags.push(t));
        i++;
        continue;
      }
      if (!val) {
        i++;
        while (i < lines.length && /^\s*-\s+/.test(lines[i])) {
          const item = lines[i]
            .replace(/^\s*-\s+/, '')
            .trim()
            .replace(/^['"]|['"]$/g, '');
          if (item) tags.push(item);
          i++;
        }
        continue;
      }
    }

    fields[key] = val.replace(/^['"]|['"]$/g, '');
    i++;
  }

  return {
    name: fields.name || fallbackName,
    description: fields.description || 'Local skill instructions',
    tags: Array.from(new Set(tags)),
    body,
  };
}

export function getAutoDetectedSkillRoots(
  workspacePath?: string,
  homeDir = os.homedir(),
): Array<{ dir: string; source: 'workspace' | 'auto-detected' }> {
  const candidates: Array<{ dir: string; source: 'workspace' | 'auto-detected' }> = [];

  if (workspacePath) {
    for (const rel of [
      '.agents/skills',
      '.claude/skills',
      '.opencode/skills',
      '.codex/skills',
      'skills',
    ]) {
      candidates.push({ dir: path.join(workspacePath, rel), source: 'workspace' });
    }
  }

  for (const rel of [
    '.agents/skills',
    '.claude/skills',
    '.opencode/skills',
    '.codex/skills',
    '.pi/skills',
    '.config/opencode/skills',
    '.config/pi/skills',
  ]) {
    candidates.push({ dir: path.join(homeDir, rel), source: 'auto-detected' });
  }

  return candidates;
}

const IGNORED_DIRS = new Set([
  'node_modules',
  '.git',
  'dist',
  'build',
  '.next',
  'target',
  '__pycache__',
]);

async function walkSkillFiles(
  rootDir: string,
  currentDir: string,
  depth: number,
  maxDepth: number,
  out: string[],
): Promise<void> {
  if (depth > maxDepth) return;
  let entries;
  try {
    entries = await fs.readdir(currentDir, { withFileTypes: true });
  } catch {
    return;
  }

  const hasSkillMd = entries.some(
    (e) => e.isFile() && e.name.toLowerCase() === 'skill.md',
  );
  if (hasSkillMd) {
    const match = entries.find(
      (e) => e.isFile() && e.name.toLowerCase() === 'skill.md',
    )!;
    out.push(path.join(currentDir, match.name));
    // Still scan nested subdirectories one level deeper if needed, unless it's a leaf skill folder
    return;
  }

  for (const entry of entries) {
    if (entry.name.startsWith('.') && entry.name !== '.agents' && entry.name !== '.claude' && entry.name !== '.opencode') {
      continue;
    }
    const full = path.join(currentDir, entry.name);
    if (entry.isDirectory()) {
      if (IGNORED_DIRS.has(entry.name)) continue;
      await walkSkillFiles(rootDir, full, depth + 1, maxDepth, out);
    } else if (
      entry.isFile() &&
      depth === 0 &&
      entry.name.toLowerCase().endsWith('.md') &&
      entry.name.toLowerCase() !== 'readme.md'
    ) {
      // Support flat skill markdown files placed directly inside a configured skills folder
      out.push(full);
    }
  }
}

function makeSkillId(filePath: string): string {
  return `skill_${crypto.createHash('sha1').update(filePath).digest('hex').slice(0, 12)}`;
}

export class SkillsService {
  async scanSkills(opts: {
    configuredDirs: string[];
    workspacePath?: string;
    autoDetect: boolean;
    homeDir?: string;
  }): Promise<LocalSkill[]> {
    const roots: Array<{ dir: string; source: LocalSkill['source'] }> = [];
    const seenRoots = new Set<string>();

    const addRoot = (dir: string, source: LocalSkill['source']) => {
      const resolved = path.resolve(dir.replace(/^~(?=$|\/)/, opts.homeDir || os.homedir()));
      if (seenRoots.has(resolved)) return;
      seenRoots.add(resolved);
      roots.push({ dir: resolved, source });
    };

    if (opts.autoDetect) {
      for (const r of getAutoDetectedSkillRoots(opts.workspacePath, opts.homeDir)) {
        if (r.source === 'workspace') addRoot(r.dir, 'workspace');
      }
    }

    for (const dir of opts.configuredDirs) {
      if (dir.trim()) addRoot(dir.trim(), 'configured');
    }

    if (opts.autoDetect) {
      for (const r of getAutoDetectedSkillRoots(opts.workspacePath, opts.homeDir)) {
        if (r.source === 'auto-detected') addRoot(r.dir, 'auto-detected');
      }
    }

    const skills: LocalSkill[] = [];
    const seenFiles = new Set<string>();

    for (const root of roots) {
      try {
        const stat = await fs.stat(root.dir);
        if (!stat.isDirectory()) continue;
      } catch {
        continue;
      }

      const files: string[] = [];
      await walkSkillFiles(root.dir, root.dir, 0, 3, files);

      for (const filePath of files) {
        const real = path.resolve(filePath);
        if (seenFiles.has(real)) continue;
        seenFiles.add(real);

        try {
          const [content, stat] = await Promise.all([
            fs.readFile(real, 'utf8'),
            fs.stat(real),
          ]);
          const fallbackName =
            path.basename(real).toLowerCase() === 'skill.md'
              ? path.basename(path.dirname(real))
              : path.basename(real, path.extname(real));
          const parsed = parseSkillMarkdown(content, fallbackName);

          skills.push({
            id: makeSkillId(real),
            name: parsed.name,
            description: parsed.description,
            filePath: real,
            rootDir: root.dir,
            source: root.source,
            tags: parsed.tags,
            content,
            body: parsed.body,
            updatedAt: stat.mtimeMs,
          });
        } catch {
          // Ignore unreadable files
        }
      }
    }

    return skills.sort((a, b) => a.name.localeCompare(b.name));
  }

  async createSkill(payload: {
    directory: string;
    name: string;
    description: string;
    body: string;
  }): Promise<LocalSkill> {
    const slug = payload.name
      .trim()
      .toLowerCase()
      .replace(/[^a-z0-9\u4e00-\u9fa5_-]+/g, '-')
      .replace(/^-+|-+$/g, '') || 'custom-skill';
    const targetDir = path.join(path.resolve(payload.directory), slug);
    await fs.mkdir(targetDir, { recursive: true });
    const filePath = path.join(targetDir, 'SKILL.md');
    const content = [
      '---',
      `name: ${payload.name.trim() || slug}`,
      `description: ${payload.description.trim() || 'Custom local skill'}`,
      '---',
      '',
      payload.body.trim(),
      '',
    ].join('\n');
    await fs.writeFile(filePath, content, 'utf8');
    const stat = await fs.stat(filePath);
    const parsed = parseSkillMarkdown(content, slug);
    return {
      id: makeSkillId(filePath),
      name: parsed.name,
      description: parsed.description,
      filePath,
      rootDir: path.resolve(payload.directory),
      source: 'configured',
      tags: parsed.tags,
      content,
      body: parsed.body,
      updatedAt: stat.mtimeMs,
    };
  }

  async updateSkill(filePath: string, content: string): Promise<LocalSkill> {
    const real = path.resolve(filePath);
    await fs.writeFile(real, content, 'utf8');
    const stat = await fs.stat(real);
    const fallbackName =
      path.basename(real).toLowerCase() === 'skill.md'
        ? path.basename(path.dirname(real))
        : path.basename(real, path.extname(real));
    const parsed = parseSkillMarkdown(content, fallbackName);
    return {
      id: makeSkillId(real),
      name: parsed.name,
      description: parsed.description,
      filePath: real,
      rootDir: path.dirname(path.dirname(real)),
      source: 'configured',
      tags: parsed.tags,
      content,
      body: parsed.body,
      updatedAt: stat.mtimeMs,
    };
  }
}
