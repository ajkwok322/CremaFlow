import fs from 'node:fs';
import { verify, createHash } from 'node:crypto';
const [file, trustedKey] = process.argv.slice(2);
if (!file || !trustedKey) throw Error('Usage: node verify-release.mjs release.zip trusted-public.pem');
const bytes = fs.readFileSync(file);
const sha = createHash('sha256').update(bytes).digest('hex');
if (
  sha !== fs.readFileSync(file + '.sha256', 'utf8').split(' ')[0] ||
  !verify(null, bytes, fs.readFileSync(trustedKey), fs.readFileSync(file + '.sig'))
)
  throw Error('Invalid release');
console.log('Signature and SHA-256 verified', sha);
