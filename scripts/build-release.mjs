import { createHash, sign, createPublicKey, verify } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const rootDir = path.resolve(import.meta.dirname, '..');
const skinDir = path.join(rootDir, 'skin');
const stageDir = fs.mkdtempSync(path.join(rootDir, '.build-stage-'));
const distDir = path.join(rootDir, 'dist');

const manifest = JSON.parse(fs.readFileSync(path.join(skinDir, 'manifest.json'), 'utf8'));
const version = manifest.version;
const outZip = path.join(distDir, `cremaflow-${version}.zip`);

process.on('exit', () => fs.rmSync(stageDir, { recursive: true, force: true }));
fs.mkdirSync(distDir, { recursive: true });

const pkg = JSON.parse(fs.readFileSync(path.join(rootDir, 'package.json'), 'utf8'));
if (!/^\d+\.\d+\.\d+$/.test(version) || version !== pkg.version ||
    manifest.license !== pkg.license || pkg.license !== 'GPL-3.0-or-later' ||
    !manifest.id || !manifest.name)
  throw Error('Invalid manifest or package metadata mismatch');

const sources = new Map([['LICENSE', path.join(rootDir, 'LICENSE')]]);
function collect(dir) {
  for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
    if (entry.name.startsWith('.')) continue;
    const file = path.join(dir, entry.name);
    if (entry.isDirectory()) collect(file);
    else if (entry.isFile()) sources.set(path.relative(skinDir, file), file);
    else throw Error('Expected a regular file: ' + file);
  }
}
collect(skinDir);
const files = [...sources.keys()].sort();
function requireFile(name, origin) {
  if (!sources.has(name)) throw Error('Missing ' + name + ' referenced by ' + origin);
}
requireFile('index.html', 'Decaid');
for (const name of files) {
  const data = fs.readFileSync(sources.get(name));
  if (/\.(html|js|css|json)$/.test(name)) {
    const text = data.toString('utf8');
    for (const [, asset] of text.matchAll(/\bassets\/([\w./-]+)/g))
      requireFile('assets/' + asset, name);
    if (name === 'index.html') {
      for (const [, ref, cache] of text.matchAll(/(?:src|href)="\.\/([^"?]+)(?:\?v=([^"]+))?"/g)) {
        requireFile(ref, name);
        if (cache && cache !== version) throw Error('Stale version in ' + ref);
      }
    }
    if (name.endsWith('.js')) {
      for (const [, ref] of text.matchAll(/(?:from\s+|import\s*\(?\s*)['"](\.{1,2}\/[^'"?]+)/g))
        requireFile(path.join(path.dirname(name), ref), name);
    }
  }
  const dest = path.join(stageDir, name);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, data);
  fs.chmodSync(dest, 0o644);
  fs.utimesSync(dest, 946684800, 946684800);
}

// Store without compression so zlib versions cannot affect the output bytes.
const tmp = path.join(stageDir, 'candidate.zip');
const env = { ...process.env, TZ: 'UTC', ZIPOPT: '', UNZIP: '', UNZIPOPT: '' };
execFileSync('zip', ['-0', '-q', '-X', tmp, ...files], { cwd: stageDir, env });
const entries = execFileSync('unzip', ['-Z1', tmp], { encoding: 'utf8', env }).trim().split('\n');
if (JSON.stringify(entries) !== JSON.stringify(files)) throw Error('Unexpected ZIP contents');
for (const name of files) {
  const expected = fs.readFileSync(sources.get(name));
  const actual = execFileSync('unzip', ['-p', tmp, name], { env, maxBuffer: expected.length + 1 });
  if (!actual.equals(expected)) throw Error('ZIP differs from source: ' + name);
}
const bytes = fs.readFileSync(tmp);
const digest = createHash('sha256').update(bytes).digest('hex');
// Optional Ed25519 release signature: lets users check that a ZIP is an official
// build. It does not restrict what anyone may do with the code (GPL-3.0).
const key = process.env.CREMAFLOW_SIGNING_KEY;
if (key) {
  const privateKey = fs.readFileSync(key);
  const signature = sign(null, bytes, privateKey);
  const pub = createPublicKey(privateKey);
  if (pub.asymmetricKeyType !== 'ed25519' || !verify(null, bytes, pub, signature))
    throw Error('Signature check failed');
  fs.writeFileSync(tmp + '.sig', signature);
  fs.writeFileSync(tmp + '.pub', pub.export({ format: 'pem', type: 'spki' }));
}
fs.writeFileSync(tmp + '.sha256', digest + '  ' + path.basename(outZip) + '\n');
if (!key && fs.existsSync(outZip + '.sig'))
  throw Error('Refusing to replace signed release with unsigned build');
for (const suffix of ['', '.sha256', ...(key ? ['.sig', '.pub'] : [])])
  fs.renameSync(tmp + suffix, outZip + suffix);
console.log(outZip, digest);
