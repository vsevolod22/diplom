import { downloadBlobFile } from './downloadBlobFile';

export function downloadJsonFile(filename: string, serializedJson: string) {
  downloadBlobFile(filename, new Blob([serializedJson], { type: 'application/json' }));
}
