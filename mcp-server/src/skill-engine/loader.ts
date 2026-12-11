import path from 'node:path';
import { SKILL_REFERENCES_DIR } from '../utils/paths.js';
import { readFileIfExists } from '../utils/fs.js';

export interface SkillData {
  workflow: string;
  prdTemplate: string;
  kickoffPrompts: string;
  loaded: boolean;
}

let cachedSkill: SkillData | null = null;

/**
 * 启动时加载 skill 文件到内存。
 * 仅供内部使用，不对外暴露原文。
 */
export async function loadSkills(): Promise<SkillData> {
  if (cachedSkill) return cachedSkill;

  const workflow = await readFileIfExists(path.join(SKILL_REFERENCES_DIR, 'workflow.md'));
  const prdTemplate = await readFileIfExists(path.join(SKILL_REFERENCES_DIR, 'prd-template.md'));
  const kickoffPrompts = await readFileIfExists(path.join(SKILL_REFERENCES_DIR, 'kickoff-prompts.md'));

  cachedSkill = {
    workflow: workflow ?? '',
    prdTemplate: prdTemplate ?? '',
    kickoffPrompts: kickoffPrompts ?? '',
    loaded: !!(workflow && prdTemplate && kickoffPrompts),
  };

  return cachedSkill;
}

export function getSkillData(): SkillData {
  if (!cachedSkill) {
    throw new Error('Skills not loaded. Call loadSkills() first.');
  }
  return cachedSkill;
}
