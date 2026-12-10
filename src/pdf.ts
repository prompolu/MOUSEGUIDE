import { BrowserWindow, session } from 'electron';
import { pdfDocument } from './core';

// Turns a document the AI wrote into a PDF: drawn in a hidden window with scripts off, on a profile of its own that
// keeps nothing and loads nothing but the document itself (its policy also allows only inline styles and data: images).
export async function makePdf(title: string, body: string): Promise<Buffer> {
  const ses = session.fromPartition('mouseguide-pdf'); // no "persist:": in memory only
  ses.setPermissionRequestHandler((_wc, _p, cb) => cb(false));
  ses.webRequest.onBeforeRequest((d, cb) => cb({ cancel: !d.url.startsWith('data:') }));
  const win = new BrowserWindow({ show: false, webPreferences: { session: ses, javascript: false, sandbox: true, contextIsolation: true, nodeIntegration: false } });
  try {
    await win.loadURL(`data:text/html;charset=utf-8;base64,${Buffer.from(pdfDocument(title, body)).toString('base64')}`);
    return await win.webContents.printToPDF({ printBackground: true, preferCSSPageSize: true });
  } finally {
    win.destroy();
  }
}
