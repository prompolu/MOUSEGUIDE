import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { parseTargets, SystemItem } from './core';

const run = promisify(execFile);

// What macOS itself says is on screen: the Dock's icons and the front app's menus, with their names and exact places.
// The AI can't tell small icons apart reliably in a screenshot (it took Finder for Safari), so it picks by name instead.
// Same permissions as the privacy check and the input hook. Names only, never what's inside a window.
// shortcut: macOS only; on Windows the taskbar is still found in the screenshot, add it with UI Automation there.
const OSA = `on itemLines(theGroup, found)
  set out to ""
  set {names, places, sizes} to found
  repeat with i from 1 to count of names
    set {x, y} to item i of places
    set {w, h} to item i of sizes
    set out to out & theGroup & tab & x & tab & y & tab & w & tab & h & tab & (item i of names as text) & linefeed
  end repeat
  return out
end itemLines
set dockItems to {{}, {}, {}}
set menuItems to {{}, {}, {}}
tell application "System Events"
  try
    tell process "Dock" to set dockItems to {name, position, size} of UI elements of list 1
  end try
  try
    tell (first process whose frontmost is true) to set menuItems to {name, position, size} of menu bar items of menu bar 1
  end try
end tell
return itemLines("Dock", dockItems) & itemLines("menu bar", menuItems)`;

// Never holds a step up for long, and never fails it: without the list, the guide works from the screenshot alone.
export async function read(): Promise<SystemItem[]> {
  if (process.platform !== 'darwin') return [];
  try { return parseTargets((await run('/usr/bin/osascript', ['-e', OSA], { timeout: 3000 })).stdout); }
  catch (e) { console.error('targets', (e as Error).message); return []; }
}
