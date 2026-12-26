// macOS のアプリ(.app)の中身。外の道具を足さずに、必要な2つのファイルだけを作る

/** 画像(PNG)を入れたアイコン。大きさごとに名前が決まっている */
export function icns(png) {
  const size = png.readUInt32BE(16), type = { 128: 'ic07', 256: 'ic08', 512: 'ic09', 1024: 'ic10' }[size];
  if (!type) throw new Error(`アイコンに使えない大きさです: ${size}`);
  const head = Buffer.alloc(16); head.write('icns', 0, 'latin1'); head.writeUInt32BE(png.length + 16, 4); head.write(type, 8, 'latin1'); head.writeUInt32BE(png.length + 8, 12);
  return Buffer.concat([head, png]);
}

/** 画面が popover を使うので、Safari 17 と同じ部品が入っている macOS 14 から。Intel と Apple シリコンの両方で同じ */
export const MAC_MIN = '14.0';
export function infoPlist({ productName, identifier, version }) {
  const values = { CFBundleName: productName, CFBundleDisplayName: productName, CFBundleIdentifier: identifier, CFBundleExecutable: 'mergebelay', CFBundleIconFile: 'icon', CFBundlePackageType: 'APPL', CFBundleShortVersionString: version, CFBundleVersion: version, CFBundleDevelopmentRegion: 'en', LSMinimumSystemVersion: MAC_MIN };
  return `<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
${Object.entries(values).map(([k, v]) => `\t<key>${k}</key><string>${v}</string>`).join('\n')}
\t<key>CFBundleLocalizations</key><array><string>en</string><string>ja</string></array>
\t<key>NSHighResolutionCapable</key><true/>
</dict>
</plist>
`;
}
