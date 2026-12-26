import { useState, type ChangeEvent } from 'react';
import type { LiveContext } from '@/features/scans/liveScanContext';
import { saveImageCommand, type Attachment, type Selection } from './archiveInput';
import { optionalAttachments, prepareArchiveSubmission, type ArchiveSelections } from './archiveSubmission';
import { useArchiveUpload } from './useArchiveUpload';

export function useArchiveForm(scope: LiveContext['scope']) {
  const [name, setName] = useState('');
  const [validateName, setValidateName] = useState(false);
  const [files, setFiles] = useState<ArchiveSelections>({
    archive: {},
    dockerfile: {},
    signature: {},
  });
  const upload = useArchiveUpload(scope);
  const pending = upload.progress !== null;
  const command = saveImageCommand(name);

  function changeName(event: ChangeEvent<HTMLInputElement>) {
    upload.clearFeedback();
    setName(event.target.value);
  }

  function blurName() {
    if (name) {
      setValidateName(true);
    }
  }

  function changeFile(kind: Attachment, selection: Selection) {
    upload.clearFeedback();
    setFiles((previous) => ({ ...previous, [kind]: selection }));
  }

  function submit(): 'name' | Attachment | undefined {
    if (pending) {
      return;
    }

    setValidateName(true);

    if (!command) {
      return 'name';
    }

    const submission = prepareArchiveSubmission(name, files);

    if ('input' in submission) {
      void upload.submit(submission.input);

      return;
    }

    if (submission.invalid === 'archive' && !files.archive.error) {
      setFiles({ ...files, archive: { error: 'Выберите архив .tar.' } });
    }

    return submission.invalid;
  }

  return {
    name,
    command,
    invalidName: validateName && !command,
    changeName,
    blurName,
    files,
    changeFile,
    count: optionalAttachments.filter((kind) => files[kind].file).length,
    pending,
    submit,
    upload,
  };
}
