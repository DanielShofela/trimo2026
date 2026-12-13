import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { detectPwaPlatform } from '../src/hooks/usePWAInstall.ts';

const ROOT = process.cwd();
const PUBLIC_DIR = path.join(ROOT, 'public');

function readPngDimensions(filePath) {
  const buf = fs.readFileSync(filePath);
  // PNG signature: 89 50 4E 47 0D 0A 1A 0A, followed by IHDR length & 'IHDR' at offset 12, width at 16, height at 20
  assert.equal(buf.subarray(0, 8).toString('hex'), '89504e470d0a1a0a', `${filePath} must be valid PNG`);
  assert.equal(buf.subarray(12, 16).toString('ascii'), 'IHDR');
  return {
    width: buf.readUInt32BE(16),
    height: buf.readUInt32BE(20),
    bytes: buf.length,
  };
}

test('1. Versioned v2 TRIMO PWA icons and logo variants exist with exact dimensions and non-zero size', () => {
  const expectedPngs = [
    { file: 'trimo-pwa-192-v2.png', width: 192, height: 192 },
    { file: 'trimo-pwa-512-v2.png', width: 512, height: 512 },
    { file: 'trimo-pwa-maskable-512-v2.png', width: 512, height: 512 },
    { file: 'trimo-apple-touch-icon-v2.png', width: 180, height: 180 },
    { file: 'trimo-logo-blue-v2.png', width: 256, height: 256 },
    { file: 'trimo-logo-white-v2.png', width: 256, height: 256 },
  ];

  for (const spec of expectedPngs) {
    const full = path.join(PUBLIC_DIR, spec.file);
    assert.equal(fs.existsSync(full), true, `Missing ${spec.file}`);
    const dims = readPngDimensions(full);
    assert.equal(dims.width, spec.width, `${spec.file} width mismatch`);
    assert.equal(dims.height, spec.height, `${spec.file} height mismatch`);
    assert.ok(dims.bytes > 500, `${spec.file} looks unexpectedly small`);
  }

  const icoPath = path.join(PUBLIC_DIR, 'trimo-favicon-v2.ico');
  const svgPath = path.join(PUBLIC_DIR, 'trimo-favicon-v2.svg');
  assert.equal(fs.existsSync(icoPath), true);
  assert.equal(fs.existsSync(svgPath), true);
  assert.ok(fs.statSync(icoPath).size > 200);
  assert.ok(fs.readFileSync(svgPath, 'utf8').includes('<svg'));
});

test('2. Obsolete TRIMO assets and duplicate root manifest.json have been removed', () => {
  for (const legacyFile of ['HeaderTrimo.png', 'HeaderTrimo2.png', 'IconTrimo.png', 'manifest.json']) {
    assert.equal(fs.existsSync(path.join(PUBLIC_DIR, legacyFile)), false, `Legacy public/${legacyFile} should not exist`);
    assert.equal(fs.existsSync(path.join(ROOT, legacyFile)), false, `Legacy ${legacyFile} should not exist`);
  }
});

test('3. index.html sets TRIMO PWA metadata, versioned icons, and early install prompt listener', () => {
  const html = fs.readFileSync(path.join(ROOT, 'index.html'), 'utf8');
  assert.match(html, /<title>TRIMO/);
  assert.match(html, /apple-mobile-web-app-title" content="TRIMO"/);
  assert.match(html, /msapplication-TileImage" content="\/trimo-pwa-192-v2\.png"/);
  assert.match(html, /href="\/trimo-apple-touch-icon-v2\.png"/);
  assert.match(html, /href="\/trimo-favicon-v2\.ico"/);
  assert.match(html, /href="\/trimo-favicon-v2\.svg"/);
  assert.match(html, /window\.__trimoInstallPrompt\s*=\s*null/);
  assert.match(html, /beforeinstallprompt/);
  assert.match(html, /appinstalled/);
});

test('4. vite.config.ts configures VitePWA autoUpdate, separated any/maskable icons, and cache cleanup', () => {
  const config = fs.readFileSync(path.join(ROOT, 'vite.config.ts'), 'utf8');
  assert.match(config, /registerType:\s*'autoUpdate'/);
  assert.match(config, /manifestFilename:\s*'manifest\.webmanifest'/);
  assert.match(config, /name:\s*'TRIMO'/);
  assert.match(config, /short_name:\s*'TRIMO'/);
  assert.match(config, /src:\s*'\/trimo-pwa-192-v2\.png'/);
  assert.match(config, /src:\s*'\/trimo-pwa-512-v2\.png'/);
  assert.match(config, /src:\s*'\/trimo-pwa-maskable-512-v2\.png'/);
  assert.match(config, /purpose:\s*'any'/);
  assert.match(config, /purpose:\s*'maskable'/);
  assert.doesNotMatch(config, /any maskable/);
  assert.match(config, /skipWaiting:\s*true/);
  assert.match(config, /clientsClaim:\s*true/);
  assert.match(config, /cleanupOutdatedCaches:\s*true/);
  assert.match(config, /\*\*\/assets\/aistudio\/\*\*/);
});

test('5. detectPwaPlatform identifies iOS, iPadOS, Android, and desktop browsers cleanly', () => {
  const originalWindow = globalThis.window;
  try {
    const withUA = (userAgent, maxTouchPoints = 0) => {
      globalThis.window = { navigator: { userAgent, maxTouchPoints } };
      return detectPwaPlatform();
    };

    assert.deepEqual(
      withUA('Mozilla/5.0 (iPhone; CPU iPhone OS 17_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Mobile/15E148 Safari/604.1'),
      { os: 'ios', browser: 'safari' }
    );

    assert.deepEqual(
      withUA('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.0 Safari/605.1.15', 5),
      { os: 'ios', browser: 'safari' }
    );

    assert.deepEqual(
      withUA('Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36'),
      { os: 'android', browser: 'chrome' }
    );

    assert.deepEqual(
      withUA('Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36 Edg/126.0.0.0'),
      { os: 'desktop', browser: 'edge' }
    );

    assert.deepEqual(
      withUA('Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36'),
      { os: 'desktop', browser: 'chrome' }
    );

    assert.deepEqual(
      withUA('Mozilla/5.0 (Macintosh; Intel Mac OS X 14_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.5 Safari/605.1.15', 0),
      { os: 'desktop', browser: 'safari' }
    );
  } finally {
    globalThis.window = originalWindow;
  }
});

test('6. PWA UI components and translations provide required install labels and placement', () => {
  const auth = fs.readFileSync(path.join(ROOT, 'components/AuthScreen.tsx'), 'utf8');
  const spaceSel = fs.readFileSync(path.join(ROOT, 'components/SpaceSelectionScreen.tsx'), 'utf8');
  const appTsx = fs.readFileSync(path.join(ROOT, 'App.tsx'), 'utf8');
  const translations = fs.readFileSync(path.join(ROOT, 'translations.ts'), 'utf8');

  assert.match(auth, /PWAInstallButton/);
  assert.match(auth, /PWAInstallBanner/);
  assert.match(spaceSel, /PWAInstallButton/);
  assert.match(spaceSel, /PWAInstallBanner/);
  assert.match(appTsx, /PWAInstallButton/);
  assert.match(translations, /Télécharger l’application/);
  assert.match(translations, /TRIMO sur votre appareil/);
  assert.match(translations, /Retrouvez vos résultats scolaires plus rapidement/);
});
