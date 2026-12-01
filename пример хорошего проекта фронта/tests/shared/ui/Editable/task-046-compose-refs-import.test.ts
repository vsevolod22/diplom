import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';
import { composeRefs } from '../../../../src/shared/utils/composeRefs/composeRefs';

const repoRoot = path.resolve(__dirname, '../../../../');
const editablePath = path.resolve(repoRoot, 'src/shared/ui/Editable/Editable.tsx');
const editableBoundaryPath = path.resolve(
  repoRoot,
  'src/shared/ui/Editable/model/editable-shared-boundary.ts',
);

describe('TASK-046 composeRefs unification for Editable', () => {
  test('Editable imports composed refs through local shared boundary', () => {
    const source = fs.readFileSync(editablePath, 'utf8');
    const boundarySource = fs.readFileSync(editableBoundaryPath, 'utf8');

    expect(source).toContain("from './model/editable-shared-boundary'");
    expect(source).not.toContain("from '@/shared/utils/composeRefs/composeRefs'");
    expect(source).not.toContain("from '@/shared/utils/compose-refs'");

    expect(boundarySource).toContain("from '@/shared/utils/composeRefs/composeRefs'");
    expect(boundarySource).toContain('export const useEditableComposedRefs = useComposedRefs;');
  });

  test('Editable keeps ref-forwarding and input interaction contract in source', () => {
    const source = fs.readFileSync(editablePath, 'utf8');

    expect(source).toContain('const composedRef = useComposedRefs(ref, (node) => setFormTrigger(node));');
    expect(source).toContain('const composedRef = useComposedRefs(ref, inputRef);');
    expect(source).toContain('inputRef.current.focus();');
    expect(source).toContain("store.setState('value', event.target.value);");
    expect(source).toContain('context.onSubmit(value);');
  });

  test('composeRefs forwards node to both callback and object refs', () => {
    const objectRef: { current: { id: string } | null } = { current: null };
    const callbackCalls: Array<{ id: string } | null> = [];

    const callbackRef = (node: { id: string } | null) => {
      callbackCalls.push(node);
    };

    const composed = composeRefs(objectRef, callbackRef);
    const node = { id: 'editable-input' };

    composed(node);

    expect(objectRef.current).toEqual(node);
    expect(callbackCalls).toEqual([node]);
  });
});
