// A document the AI wrote: a small preview, and a window over the app to read all of it. Both are sandboxed frames:
// nothing in the document runs or loads.
import React, { useEffect, useMemo, useState } from 'react';
import { Box, Button, Dialog, IconButton, Stack, Typography } from '@mui/material';
import { pdfDocument } from '../src/core.ts';
import { CloseIcon } from './icons.jsx';

const S = window.mg.strings;
const TOP = window.mg.platform === 'web' ? 0 : 36; // the desktop window's title bar takes the clicks there

// The browser panel's page is drawn over everything in the window, so it makes way while #pdfView is there (browser.jsx).
function Reader({ title, doc, close, children }) {
  useEffect(() => { dispatchEvent(new Event('resize')); return () => { dispatchEvent(new Event('resize')); }; }, []);
  return <>
    <Stack direction="row" sx={{ alignItems: 'center', gap: 1, pl: 2, pr: 1, py: 1, borderBottom: 1, borderColor: 'divider' }}>
      <Typography id="pdfViewTitle" component="h2" noWrap sx={{ flex: 1, minWidth: 0, fontSize: 15, fontWeight: 600 }}>{title}</Typography>
      {children}
      <IconButton id="pdfClose" aria-label={S.pdfClose} onClick={close}><CloseIcon sx={{ fontSize: 18 }} /></IconButton>
    </Stack>
    <Box component="iframe" title={title} sandbox="" srcDoc={doc} sx={{ flex: 1, minHeight: 0, width: '100%', border: 0, bgcolor: '#fff' }} />
  </>;
}

// actions: buttons shown next to "View", and in the reader too.
export function PdfPreview({ title, html, actions }) {
  const [open, setOpen] = useState(false);
  const doc = useMemo(() => pdfDocument(title, html), [title, html]);
  const close = () => setOpen(false);
  return <>
    <Box component="iframe" title={title} sandbox="" srcDoc={doc} tabIndex={-1} aria-hidden="true"
      sx={{ display: 'block', width: '100%', height: 240, border: 1, borderColor: 'divider', borderRadius: '8px', bgcolor: '#fff', pointerEvents: 'none' }} />
    <Stack direction="row" sx={{ gap: 1, flexWrap: 'wrap' }}>
      <Button className="btn pdfOpen" variant="outlined" color="inherit" onClick={() => setOpen(true)}>{S.pdfOpen}</Button>
      {actions}
    </Stack>
    <Dialog id="pdfView" open={open} onClose={close} fullWidth maxWidth="md" aria-labelledby="pdfViewTitle"
      sx={{ '& .MuiDialog-paper': { m: 2, mt: `${TOP + 16}px`, height: `calc(100% - ${TOP + 32}px)`, maxHeight: 'none', borderRadius: '14px', overflow: 'hidden' } }}>
      <Reader title={title} doc={doc} close={close}>{actions}</Reader>
    </Dialog>
  </>;
}
