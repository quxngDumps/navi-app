// The notification channels name their sound files as text ('notice_siren.wav'), so nothing in the code points at
// res/raw/notice_*. Release builds shrink resources and would delete them, leaving the channels silent.
const { withDangerousMod } = require('expo/config-plugins');
const fs = require('node:fs');
const path = require('node:path');

const KEEP = `<?xml version="1.0" encoding="utf-8"?>
<resources xmlns:tools="http://schemas.android.com/tools" tools:keep="@raw/notice_*" />
`;

module.exports = config => withDangerousMod(config, ['android', async c => {
  const dir = path.join(c.modRequest.platformProjectRoot, 'app', 'src', 'main', 'res', 'raw');
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'keep.xml'), KEEP);
  return c;
}]);
