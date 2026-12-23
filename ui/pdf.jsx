// A document the AI wrote: a small picture of its first page, and a window over the app to read all of it. Both are sandboxed frames:
// nothing in the document runs or loads.
import React, { useEffect, useMemo, useState } from 'react';
import { Box, Button, Dialog, IconButton, Stack, Typography } from '@mui/material';
import { pdfDocument } from '../src/core.ts';
import { CloseIcon } from './icons.jsx';

const S = window.mg.strings;
const TOP = window.mg.platform === 'web' ? 0 : 36; // the desktop window's title bar takes the clicks there

// The browser panel's page is drawn over everything in the window, so it makes way while #pdfView is there (browser.jsx).
function Reader({ title, doc, close, note, children }) {
  useEffect(() => { dispatchEvent(new Event('resize')); return () => { dispatchEvent(new Event('resize')); }; }, []);
  return <>
    <Stack direction="row" sx={{ flex: 'none', alignItems: 'center', flexWrap: 'wrap', gap: 1, p: '10px 12px 10px 22px', borderBottom: 1, borderColor: 'divider' }}>
      <Typography id="pdfViewTitle" component="h2" noWrap sx={{ flex: 1, minWidth: 120, fontSize: 17, fontWeight: 700, letterSpacing: '-0.015em' }}>{title}</Typography>
      <Box sx={{ order: { xs: 1, sm: 0 }, flexBasis: { xs: '100%', sm: 'auto' }, '&:empty': { display: 'none' } }}>{children}</Box>
      <IconButton id="pdfClose" aria-label={S.pdfClose} onClick={close}><CloseIcon /></IconButton>
      <Box sx={{ order: 2, flexBasis: '100%', '&:empty': { display: 'none' } }}>{note}</Box>
    </Stack>
    <Box component="iframe" title={title} sandbox="" srcDoc={doc} sx={{ flex: 1, minHeight: 0, width: '100%', border: '0 solid #fff', borderWidth: { xs: '16px 0 0 16px', sm: '28px 0 0 32px' }, bgcolor: '#fff' }} />
  </>;
}

// The page as it will be printed: A4 is 794 px wide, with 60 px margins (src/core.ts, PDF_STYLE).
const SCALE = 114 / 794;
// actions: buttons shown before "View", and in the reader too. children: what they have to say ("couldn't save"), in both places.
export function PdfPreview({ title, html, actions, children }) {
  const [open, setOpen] = useState(false);
  const doc = useMemo(() => pdfDocument(title, html), [title, html]);
  const close = () => setOpen(false);
  return <>
    <Stack sx={{ flexDirection: { xs: 'column', sm: 'row' }, gap: '16px 18px' }}>
      <Box sx={{ flex: 'none', boxSizing: 'border-box', width: 116, height: 158, p: `${60 * SCALE}px`, overflow: 'hidden', border: '1px solid', borderColor: 'divider', borderRadius: '4px', bgcolor: '#fff' }}>
        <Box component="iframe" title={title} sandbox="" srcDoc={doc} tabIndex={-1} aria-hidden="true" scrolling="no" sx={{ display: 'block', width: 794 - 120, height: 980, border: 0, transform: `scale(${SCALE})`, transformOrigin: '0 0', pointerEvents: 'none' }} />
      </Box>
      <Stack sx={{ flex: 1, minWidth: 0, alignItems: 'flex-start', gap: '4px' }}>
        <Typography component="h3" sx={{ fontSize: 17, fontWeight: 700, letterSpacing: '-0.015em', lineHeight: 1.3, overflowWrap: 'anywhere' }}>{title}</Typography>
        <Typography variant="body2" color="textSecondary">PDF</Typography>
        <Stack direction="row" sx={{ flexWrap: 'wrap', gap: 1, mt: 'auto', pt: '10px' }}>
          {actions}
          <Button className="btn pdfOpen" variant="outlined" onClick={() => setOpen(true)}>{S.pdfOpen}</Button>
        </Stack>
        {children}
      </Stack>
    </Stack>
    <Dialog id="pdfView" open={open} onClose={close} fullWidth maxWidth="md" aria-labelledby="pdfViewTitle"
      sx={{ '& .MuiDialog-paper': { m: 2, mt: `${TOP + 16}px`, height: `calc(100% - ${TOP + 32}px)`, maxHeight: 'none', overflow: 'hidden' } }}>
      <Reader title={title} doc={doc} close={close} note={children}>{actions}</Reader>
    </Dialog>
  </>;
}
