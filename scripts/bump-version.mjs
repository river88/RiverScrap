import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');

const sharedIndexPath = path.join(rootDir, 'packages/shared/src/index.ts');
const extManifestPath = path.join(rootDir, 'apps/extension/manifest.json');

function getKstTimestamp(date = new Date()) {
  const kst = new Date(date.getTime() + 9 * 60 * 60 * 1000);
  const pad = (n) => String(n).padStart(2, '0');
  return (
    `${kst.getUTCFullYear()}-${pad(kst.getUTCMonth() + 1)}-${pad(kst.getUTCDate())} ` +
    `${pad(kst.getUTCHours())}:${pad(kst.getUTCMinutes())}`
  );
}

const sharedContent = fs.readFileSync(sharedIndexPath, 'utf8');
const match = sharedContent.match(/export const APP_VERSION = '(\d+)\.(\d+)\.(\d+)';/);
if (!match) {
  console.error('Could not find APP_VERSION in packages/shared/src/index.ts');
  process.exit(1);
}

const nextVersion = `${match[1]}.${match[2]}.${Number(match[3]) + 1}`;
const updatedAt = getKstTimestamp();

let nextShared = sharedContent.replace(
  /export const APP_VERSION = '[^']+';/,
  `export const APP_VERSION = '${nextVersion}';`,
);

if (/export const APP_UPDATED_AT = '[^']*';/.test(nextShared)) {
  nextShared = nextShared.replace(
    /export const APP_UPDATED_AT = '[^']*';/,
    `export const APP_UPDATED_AT = '${updatedAt}';`,
  );
} else {
  nextShared = nextShared.replace(
    /export const APP_VERSION = '[^']+';/,
    `export const APP_VERSION = '${nextVersion}';\nexport const APP_UPDATED_AT = '${updatedAt}';`,
  );
}

fs.writeFileSync(sharedIndexPath, nextShared, 'utf8');

// 확장 프로그램 manifest.json 버전도 함께 동기화
const manifest = JSON.parse(fs.readFileSync(extManifestPath, 'utf8'));
manifest.version = nextVersion;
fs.writeFileSync(extManifestPath, `${JSON.stringify(manifest, null, 2)}\n`, 'utf8');

console.log(`✓ Bumped RiverScrap -> v${nextVersion} (${updatedAt} KST)`);
