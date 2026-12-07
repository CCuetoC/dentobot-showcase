import { readFile, writeFile } from 'node:fs/promises';
import { createHash } from 'node:crypto';
import { execFileSync } from 'node:child_process';

const apiUrl = (process.env.MINI_APP_API_URL || '').trim();
const config = `// Archivo generado durante el build. No contiene secretos.\nwindow.DENTOBOT_API_URL = ${JSON.stringify(apiUrl)};\n`;
await writeFile('public/config.js', config, 'utf8');

let version;
try {
  version = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { encoding: 'utf8' }).trim();
} catch {
  const source = await Promise.all(['public/app.js', 'public/styles.css', 'public/money.js', 'public/request.js', 'public/date-utils.js'].map((file) => readFile(file)));
  version = createHash('sha256').update(Buffer.concat(source)).digest('hex').slice(0, 12);
}

const replaceVersion = (content) => content.replaceAll('__DENTOBOT_ASSET_VERSION__', version);
const indexPath = 'public/index.html';
const appPath = 'public/app.js';
await writeFile(indexPath, replaceVersion(await readFile(indexPath, 'utf8')), 'utf8');
await writeFile(appPath, replaceVersion(await readFile(appPath, 'utf8')), 'utf8');
