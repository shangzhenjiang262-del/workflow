import { getPrototypePath } from '../utils/paths.js';
import { writeFileSafe, fileExists } from '../utils/fs.js';
import { assertWorkspaceId } from '../utils/tenant.js';

export interface AnnotationScaffoldResult {
  success: boolean;
  filePath: string;
  action: 'created' | 'skipped';
  message: string;
}

/**
 * 生成 YML 批注骨架文件
 */
export async function scaffoldAnnotation(
  workspaceId: string,
  requirement: string,
  pageName: string
): Promise<AnnotationScaffoldResult> {
  assertWorkspaceId(workspaceId);
  const htmlFile = pageName.endsWith('.html') ? pageName : `${pageName}.html`;
  const ymlFile = `${htmlFile}.yml`;
  const filePath = getPrototypePath(workspaceId, requirement, ymlFile);

  if (await fileExists(filePath)) {
    return {
      success: false,
      filePath,
      action: 'skipped',
      message: '批注文件已存在，请使用 write_requirement_file 更新',
    };
  }

  const title = pageName.replace(/\.html$/, '');

  const yml = `page:
  file: ${htmlFile}
  title: ${title}
  description: ${title}功能页面

annotations:
  - id: anno-1
    selector: "[data-anno='anno-1']"
    label: 批注标题
    type: logic
    entry: |
      入口路径
    precondition: |
      无
    rules: |
      [REQ-1 · new]
      业务规则描述
`;

  await writeFileSafe(filePath, yml);

  return {
    success: true,
    filePath,
    action: 'created',
    message: `已生成批注骨架: ${ymlFile}`,
  };
}
