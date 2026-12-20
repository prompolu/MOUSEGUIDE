// electron-builder afterPack hook: macOS shows the app as "Lemai" (Finder, Dock, menu bar, Settings). The file name, the
// bundle id and Info.plist's own names stay MouseGuide: the in-app updater, the saved data and the permissions of
// installed apps are tied to them. Finder uses these names only while Info.plist's display name matches the file name.
const fs = require('node:fs');
const path = require('node:path');

exports.default = async function nameMac(context) {
  if (context.electronPlatformName !== 'darwin') return;
  const res = path.join(context.appOutDir, `${context.packager.appInfo.productFilename}.app`, 'Contents', 'Resources');
  const langs = fs.readdirSync(res).filter((f) => f.endsWith('.lproj'));
  if (!langs.includes('en.lproj')) throw new Error('no languages in the app to name it in');
  for (const l of langs) fs.writeFileSync(path.join(res, l, 'InfoPlist.strings'), '"CFBundleDisplayName" = "Lemai";\n"CFBundleName" = "Lemai";\n');
};
