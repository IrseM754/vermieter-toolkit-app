/**
 * Browser-side PDF rendering with pdfmake (T-50b). pdfmake and its bundled Roboto fonts are loaded
 * only when the user asks for a PDF (dynamic import), so the app start stays small. Everything runs
 * locally; the fonts come from the app bundle, nothing is fetched from another host (CLAUDE.md §6).
 */
import type { TDocumentDefinitions } from 'pdfmake/interfaces';

type PdfMake = typeof import('pdfmake/build/pdfmake');

let loaded: Promise<PdfMake> | undefined;

async function loadPdfMake(): Promise<PdfMake> {
  const [pdfMakeModule, vfsModule] = await Promise.all([
    import('pdfmake/build/pdfmake'),
    import('pdfmake/build/vfs_fonts'),
  ]);
  const pdfMake = (pdfMakeModule as { default?: PdfMake }).default ?? pdfMakeModule;
  pdfMake.addVirtualFileSystem(vfsModule.default);
  return pdfMake;
}

export async function downloadPdf(
  definition: TDocumentDefinitions,
  fileName: string,
): Promise<void> {
  loaded ??= loadPdfMake();
  const pdfMake = await loaded;
  await pdfMake.createPdf(definition).download(fileName);
}
