import { archiveResponse, unconfirmed, type UploadResult } from './archiveResponse';

export type ArchiveInput = {
  imageReference: string;
  archive: File;
  dockerfile?: File;
  signature?: File;
};

function archiveBody(input: ArchiveInput) {
  const body = new FormData();
  body.set('imageReference', input.imageReference);
  body.set('archive', input.archive);

  if (input.dockerfile) {
    body.set('dockerfile', input.dockerfile);
  }

  if (input.signature) {
    body.set('signature', input.signature);
  }

  return body;
}

export function uploadArchive(
  request: XMLHttpRequest,
  subject: string,
  input: ArchiveInput,
  onProgress: (percent: number) => void,
): Promise<UploadResult> {
  const body = archiveBody(input);

  return new Promise((resolve) => {
    // XHR sends same-origin cookies by default and exposes real upload progress.
    request.upload.onprogress = ({ lengthComputable, loaded, total }) => {
      if (lengthComputable && total > 0) {
        onProgress(Math.floor((loaded / total) * 100));
      }
    };
    request.upload.onload = () => onProgress(100);
    request.onload = () => resolve(archiveResponse(request.status, request.response));
    request.onabort = request.onerror = request.ontimeout = () => resolve({ error: unconfirmed });
    request.open('POST', '/api/v1/browser/archive-scans');
    request.setRequestHeader('X-Archive-Subject', subject);
    request.responseType = 'json';
    request.timeout = 10 * 60 * 1000;
    request.send(body);
  });
}
