const fs = require('fs');
const path = require('path');

// Upstream react-native-wifi-reborn@4.14.0 has a syntax typo on line 314 of ios/RNWifi.m (`});` instead of `}];`).
const file = path.join(__dirname, '..', 'node_modules', 'react-native-wifi-reborn', 'ios', 'RNWifi.m');
if (!fs.existsSync(file)) process.exit(0);
const src = fs.readFileSync(file, 'utf8');
const bad = '                                        });\n                                    });\n                                });';
const fixed = '                                        });\n                                    }];\n                                });';
if (src.includes(bad)) {
  fs.writeFileSync(file, src.replace(bad, fixed));
  console.log('Patched react-native-wifi-reborn/ios/RNWifi.m');
}
