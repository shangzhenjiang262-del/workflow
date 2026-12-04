import { validateRequirement, type ValidationResult } from '../skill-engine/validator.js';
import { assertWorkspaceId } from '../utils/tenant.js';

export interface ValidateResponse {
  workspaceId: string;
  requirement: string;
  overallPassed: boolean;
  results: ValidationResult[];
  summary: string;
}

/**
 * 校验需求产物完整性，返回自检报告
 */
export async function validateRequirementTool(
  workspaceId: string,
  requirement: string
): Promise<ValidateResponse> {
  assertWorkspaceId(workspaceId);
  const results = await validateRequirement(workspaceId, requirement);
  const overallPassed = results.every(r => r.passed);

  const failedChecks = results
    .flatMap(r => r.checks.filter(c => !c.passed).map(c => `[${r.group}] ${c.label}${c.detail ? ': ' + c.detail : ''}`));

  const summary = overallPassed
    ? '所有自检项通过'
    : `${failedChecks.length} 项未通过:\n${failedChecks.map(f => `  - ${f}`).join('\n')}`;

  return {
    workspaceId,
    requirement,
    overallPassed,
    results,
    summary,
  };
}
