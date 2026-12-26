import pdfMake from 'pdfmake/build/pdfmake';
import fonts from 'pdfmake/build/vfs_fonts';
import { documentDefinition } from './pdfDefinition';
import type { ReportDocument } from './reportDocument';

pdfMake.addVirtualFileSystem(fonts);

self.addEventListener('message', async ({ data }: MessageEvent<ReportDocument>) => {
  try {
    self.postMessage(await pdfMake.createPdf(documentDefinition(data)).getBlob());
  } catch {
    self.postMessage(null);
  }
});
