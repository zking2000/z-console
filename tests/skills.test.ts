import fs from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import {
  parseSkillMarkdown,
  SkillsService,
} from '../src/main/services/skills';

describe('SkillsService & parseSkillMarkdown', () => {
  let tmpDir: string;
  let service: SkillsService;

  beforeEach(async () => {
    tmpDir = await fs.mkdtemp(path.join(os.tmpdir(), 'zconsole-skills-'));
    service = new SkillsService();
  });

  afterEach(async () => {
    await fs.rm(tmpDir, { recursive: true, force: true });
  });

  it('parses YAML frontmatter with multiline description and tags', () => {
    const raw = `---
name: react-error-debugger
description: >
  Diagnose React hydration and hook errors
  from pasted screenshots.
tags:
  - react
  - debugging
---

# Instructions
1. Inspect the stack trace carefully.
`;
    const parsed = parseSkillMarkdown(raw, 'fallback');
    expect(parsed.name).toBe('react-error-debugger');
    expect(parsed.description).toContain('Diagnose React hydration');
    expect(parsed.tags).toEqual(['react', 'debugging']);
    expect(parsed.body).toContain('# Instructions');
  });

  it('scans workspace and configured local skill directories without duplicates', async () => {
    const workspaceDir = path.join(tmpDir, 'workspace');
    const customSkillsDir = path.join(tmpDir, 'custom-skills');
    const wsSkillDir = path.join(workspaceDir, '.agents', 'skills', 'ws-helper');
    await fs.mkdir(wsSkillDir, { recursive: true });
    await fs.mkdir(customSkillsDir, { recursive: true });

    await fs.writeFile(
      path.join(wsSkillDir, 'SKILL.md'),
      `---\nname: ws-helper\ndescription: Workspace skill\n---\nUse project conventions.`,
      'utf8',
    );

    const created = await service.createSkill({
      directory: customSkillsDir,
      name: 'error-triage',
      description: 'Analyze error screenshots',
      body: 'Read stack trace line by line.',
    });
    expect(created.name).toBe('error-triage');

    const scanned = await service.scanSkills({
      configuredDirs: [customSkillsDir, customSkillsDir],
      workspacePath: workspaceDir,
      autoDetect: true,
      homeDir: path.join(tmpDir, 'empty-home'),
    });

    expect(scanned.map((s) => s.name)).toEqual(['error-triage', 'ws-helper']);
    expect(scanned.find((s) => s.name === 'ws-helper')?.source).toBe('workspace');
    expect(scanned.find((s) => s.name === 'error-triage')?.source).toBe('configured');

    const updated = await service.updateSkill(
      created.filePath,
      `---\nname: error-triage\ndescription: Updated desc\n---\nUpdated body.`,
    );
    expect(updated.description).toBe('Updated desc');
    expect(updated.body).toBe('Updated body.');
  });
});
