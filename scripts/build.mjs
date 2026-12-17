/**
 * Dual-target build script for LINUX DO Shot.
 * Generates:
 *   - dist/chrome/   (Manifest V3 with background.service_worker)
 *   - dist/firefox/  (Manifest V3 with background.scripts & browser_specific_settings.gecko)
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const SRC = path.join(ROOT, 'src');
const DIST = path.join(ROOT, 'dist');

function copyDir(src, dest) {
  fs.mkdirSync(dest, { recursive: true });
  for (const entry of fs.readdirSync(src, { withFileTypes: true })) {
    if (entry.name === 'manifest.base.json') continue;
    const srcPath = path.join(src, entry.name);
    const destPath = path.join(dest, entry.name);
    if (entry.isDirectory()) {
      copyDir(srcPath, destPath);
    } else {
      fs.copyFileSync(srcPath, destPath);
    }
  }
}

function buildTarget(target) {
  const outDir = path.join(DIST, target);
  fs.rmSync(outDir, { recursive: true, force: true });
  copyDir(SRC, outDir);

  const baseManifest = JSON.parse(
    fs.readFileSync(path.join(SRC, 'manifest.base.json'), 'utf8')
  );

  if (target === 'chrome') {
    baseManifest.background = {
      service_worker: 'background/background.js',
    };
    baseManifest.minimum_chrome_version = '102';
  } else if (target === 'firefox') {
    baseManifest.background = {
      scripts: ['background/background.js'],
    };
    baseManifest.browser_specific_settings = {
      gecko: {
        id: 'linuxdo-shot@linuxdo.community',
        strict_min_version: '140.0',
        data_collection_permissions: {
          required: ['none'],
        },
      },
    };
  }

  fs.writeFileSync(
    path.join(outDir, 'manifest.json'),
    JSON.stringify(baseManifest, null, 2) + '\n',
    'utf8'
  );
  console.log(`Built dist/${target}/`);
}

buildTarget('chrome');
buildTarget('firefox');
