import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const fileUploadPath = path.resolve(repoRoot, 'src/shared/ui/FileUpload/FileUpload.tsx');
const fileUploadStorePath = path.resolve(repoRoot, 'src/shared/ui/FileUpload/model/store.ts');

describe('shared file upload value change contract', () => {
  it('propagates accepted files through the store callback without a second manual replay', () => {
    const fileUploadSource = fs.readFileSync(fileUploadPath, 'utf8');
    const fileUploadStoreSource = fs.readFileSync(fileUploadStorePath, 'utf8');

    expect(fileUploadStoreSource).toContain('onValueChange?.(toFileList(files));');
    expect(fileUploadSource).toContain("store.dispatch({ type: 'ADD_FILES', files: acceptedFiles });");
    expect(fileUploadSource).not.toContain('const currentFiles = Array.from(store.getState().files.values()).map((f) => f.file);');
    expect(fileUploadSource).not.toContain('onValueChange([...currentFiles]);');
  });
});
