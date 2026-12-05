// Mechanical sizing/packaging of the approved transparent mark; requires ffmpeg.
const { spawnSync } = require('node:child_process');
const path = require('node:path');
const root = path.resolve(__dirname, '..');
const mark = path.join(root, 'assets/brand/navicare-mark.png');

function render(output, canvas, size, { white = false, mask = false } = {}) {
  const inputs = white
    ? ['-f', 'lavfi', '-i', `color=c=white:s=${canvas}x${canvas}`, '-i', mark]
    : ['-i', mark];
  const filter = white
    ? `[1:v]scale=${size}:${size}:flags=lanczos[mark];[0:v][mark]overlay=(W-w)/2:(H-h)/2:format=auto,format=rgb24`
    : `format=rgba,scale=${size}:${size}:flags=lanczos,pad=${canvas}:${canvas}:(ow-iw)/2:(oh-ih)/2:color=0x00000000${mask ? ',lutrgb=r=255:g=255:b=255' : ''}`;
  const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...inputs,
    '-filter_complex', filter, '-frames:v', '1', '-compression_level', '9',
    path.join(root, 'assets', output)], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error(`Could not generate ${output}`);
}

render('icon.png', 1024, 780, { white: true });
// Keep the emblem inside Android adaptive-icon safe space (central 66/108).
render('android-icon-foreground.png', 1024, 640);
render('android-icon-monochrome.png', 1024, 640, { mask: true });
render('splash-icon.png', 512, 480);
render('notification-icon.png', 96, 88, { mask: true });
render('favicon.png', 64, 52, { white: true });

// Crop the transparent master to the horizontal lockup, retaining edge padding.
for (const dark of [false, true]) {
  const filter = 'crop=1954:572:85:95,format=rgba' + (dark
    ? ",geq=r='if(gt(b(X,Y),r(X,Y)),243,r(X,Y))':g='if(gt(b(X,Y),r(X,Y)),246,g(X,Y))':b='if(gt(b(X,Y),r(X,Y)),251,b(X,Y))':a='alpha(X,Y)'"
    : '') + ',scale=900:-1:flags=lanczos';
  const result = spawnSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y',
    '-i', path.join(root, 'assets/brand/navicare-horizontal-master.png'),
    '-vf', filter, '-frames:v', '1', '-compression_level', '9',
    path.join(root, `assets/brand/navicare-horizontal${dark ? '-dark' : ''}.png`)], { stdio: 'inherit' });
  if (result.error) throw result.error;
  if (result.status !== 0) throw new Error('Could not generate horizontal logo');
}
