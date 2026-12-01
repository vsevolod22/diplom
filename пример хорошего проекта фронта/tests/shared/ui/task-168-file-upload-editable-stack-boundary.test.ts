import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const editableRoot = path.resolve(repoRoot, 'src/shared/ui/Editable');
const fileUploadRoot = path.resolve(repoRoot, 'src/shared/ui/FileUpload');

const editableComponentPath = path.resolve(editableRoot, 'Editable.tsx');
const editableBoundaryPath = path.resolve(editableRoot, 'model/editable-shared-boundary.ts');

const fileUploadComponentPath = path.resolve(fileUploadRoot, 'FileUpload.tsx');
const fileUploadBoundaryPath = path.resolve(fileUploadRoot, 'model/file-upload-shared-boundary.ts');

const collectSourceFiles = (dirPath: string): string[] => {
  return fs.readdirSync(dirPath, { withFileTypes: true }).flatMap((entry) => {
    const targetPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      return collectSourceFiles(targetPath);
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    return entry.isFile() && isSourceFile ? [targetPath] : [];
  });
};

describe('TASK-168 file-upload + editable stack boundary contracts', () => {
  test('keeps deep shared imports behind local boundary files in Editable and FileUpload stacks', () => {
    const allowedImportFiles = new Set([editableBoundaryPath, fileUploadBoundaryPath]);
    const files = [...collectSourceFiles(editableRoot), ...collectSourceFiles(fileUploadRoot)].filter(
      (filePath) => !allowedImportFiles.has(filePath),
    );

    const forbiddenLineMatchers = [
      "from '@/shared/utils';",
      'from "@/shared/utils";',
      "from '@/shared/utils/composeRefs/composeRefs';",
      'from "@/shared/utils/composeRefs/composeRefs";',
      "from '@/shared/ui/VisuallyHiddenInput/VisuallyHiddenInput';",
      'from "@/shared/ui/VisuallyHiddenInput/VisuallyHiddenInput";',
    ];

    const violations = files
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenLineMatchers.some((pattern) => line.trim().includes(pattern)))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
    expect(files).toContain(editableComponentPath);
    expect(files).toContain(fileUploadComponentPath);
  });

  test('wires Editable and FileUpload through explicit local boundary facades', () => {
    const editableSource = fs.readFileSync(editableComponentPath, 'utf8');
    const editableBoundarySource = fs.readFileSync(editableBoundaryPath, 'utf8');
    const fileUploadSource = fs.readFileSync(fileUploadComponentPath, 'utf8');
    const fileUploadBoundarySource = fs.readFileSync(fileUploadBoundaryPath, 'utf8');

    expect(editableSource).toContain("from './model/editable-shared-boundary';");
    expect(editableSource).toContain('EditableVisuallyHiddenInput as VisuallyHiddenInput');
    expect(editableSource).toContain('resolveEditableClassName as cn');
    expect(editableSource).toContain('useEditableComposedRefs as useComposedRefs');

    expect(editableBoundarySource).toContain(
      "import { VisuallyHiddenInput } from '@/shared/ui/VisuallyHiddenInput/VisuallyHiddenInput';",
    );
    expect(editableBoundarySource).toContain("import { cn } from '@/shared/utils';");
    expect(editableBoundarySource).toContain(
      "import { useComposedRefs } from '@/shared/utils/composeRefs/composeRefs';",
    );
    expect(editableBoundarySource).toContain('export const resolveEditableClassName = cn;');
    expect(editableBoundarySource).toContain('export const EditableVisuallyHiddenInput = VisuallyHiddenInput;');
    expect(editableBoundarySource).toContain('export const useEditableComposedRefs = useComposedRefs;');

    expect(fileUploadSource).toContain("from './model/file-upload-shared-boundary';");
    expect(fileUploadSource).toContain('resolveFileUploadClassName as cn');

    expect(fileUploadBoundarySource).toContain("import { cn } from '@/shared/utils';");
    expect(fileUploadBoundarySource).toContain('export const resolveFileUploadClassName = cn;');
  });
});
