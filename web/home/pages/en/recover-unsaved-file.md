title: Recover an unsaved Word or Excel file: 4 ways
description: Word or Excel closed without saving? Where to find AutoRecover, unsaved files and version history, on Windows and Mac.
updated: 2026-12-16
same: recover
---
# Recover an unsaved Word or Excel file

Open Word or Excel again first: after a crash, a **Document Recovery** pane often offers the latest version. If it doesn't appear, go to **File** › **Info** › **Manage Document** › **Recover Unsaved Documents**. Don't create a new file over the old one in the meantime, and try the methods in order.

## 1. The recovery pane, on restart

After a power cut or a crash, open Word or Excel and do nothing else. The **Document Recovery** pane on the left lists the saved versions. Click the most recent, check it, then **File** › **Save As** right away.

## 2. Files that were never saved

If you closed a new document and answered "Don't Save":

- **Word:** **File** › **Info** › **Manage Document** › **Recover Unsaved Documents**.
- **Excel:** **File** › **Info** › **Manage Workbook** › **Recover Unsaved Workbooks**.

A folder opens with the drafts Office kept. Open the right one, then save it under a new name. These drafts are deleted after a few days: do it soon.

## 3. Version history (OneDrive or SharePoint)

If the file is on OneDrive or SharePoint, **AutoSave** is on at the top left and every version is kept: **File** › **Info** › **Version History**. Open an older version and restore it.

## 4. The AutoRecover folder

Go to **File** › **Options** › **Save**: the **AutoRecover file location** line gives the folder. Paste that path into File Explorer. Word's files there often end in **.asd**: open them from Word with **File** › **Open**.

On a Mac, Word keeps them in a hidden folder: in Finder, **Go** › **Go to Folder**, then paste `~/Library/Containers/com.microsoft.Word/Data/Library/Preferences/AutoRecovery`.

## So it doesn't happen again

1. **File** › **Options** › **Save**: set AutoRecover to **5 minutes** and tick **Keep the last AutoRecovered version if I close without saving**.
2. Keep important files on OneDrive to get version history.
3. Get used to **Ctrl + S** (Cmd + S on a Mac) after every important paragraph.

## What these methods can't do

If AutoRecover was off and the file was never saved, nothing is left on the computer. Be wary of paid "miracle" tools: they find deleted files, not text that was never saved.

## Or let Lemai show you

In the Lemai app for [Mac or Windows](/download/), ask "recover my unsaved Word document": the live guide points to each click, step by step, and you do the clicking.

## Questions

### How long are unsaved drafts kept?

Only a few days, according to Microsoft. Recover the file the same day if you can.

### I saved over an older version. Can I go back?

Yes if the file is on OneDrive or SharePoint (Version History). On Windows, also try right-click on the file › Properties › Previous Versions, if Windows backups are on.

### The file was on a USB stick. What now?

Plug it in and open the file from Word: AutoRecover works there too. If the file was deleted from the stick, it doesn't go to the Recycle Bin.

### Does it work for PowerPoint?

Yes: File › Info › Manage Presentation › Recover Unsaved Presentations.
