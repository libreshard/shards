// Checks the gallery's entries (shards/<id>.json and connectors/<id>.json). Run by CI on every pull
// request:
//
//   node tools/check.mjs                 check every entry's fields
//   node tools/check.mjs --download      also download each file, check its size and sha256, and run
//                                        it through LibreShard's own install checks
//   node tools/check.mjs --authors       on a pull request: a connector entry it adds or changes must
//                                        come from the GitHub account the entry names (PR_AUTHOR,
//                                        PR_ASSOCIATION and BASE_REF from the workflow)
//
// --download needs a checkout of the LibreShard app with its dependencies installed, given in
// LIBRESHARD_DIR (CI does that). It compares the entry with the manifest: the gallery shows the
// entry before anyone downloads anything, so they must agree (a shard's keys, a connector's
// destinations). For a connector it also checks that its code is readable, and prints what the
// reviewer should look at.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([a-z]:)/i, '$1')), '..');
const MAX_BYTES = 50 * 1024 * 1024; // LibreShard's install limit
const MAX_SCREENSHOT = 500 * 1024;
const MAX_LINE = 1000; // a longer line of JavaScript reads as minified
export const TAGS = ['games', 'streaming', 'creative', 'video', 'audio', 'office', 'development', 'desktop', 'accessibility', 'other'];
const FIELDS = ['id', 'name', 'author', 'description', 'icon', 'version', 'minAppVersion', 'license', 'url', 'tags', 'screenshot', 'keys', 'apps', 'download', 'paid', 'price', 'buyUrl'];
const CONNECTOR_FIELDS = ['id', 'name', 'author', 'github', 'description', 'icon', 'version', 'minAppVersion', 'license', 'url', 'source', 'tags', 'screenshot', 'connect', 'files', 'download'];
// Who may publish for any account: the repository's owner and its organization's members
const MAINTAINERS = ['OWNER', 'MEMBER'];

const ID = /^[a-z0-9-]{1,64}$/;
const SHA256 = /^[0-9a-f]{64}$/;
const VERSION = /^\d+(\.\d+){0,2}([-+][0-9A-Za-z.-]+)?$/;
const LICENSE = /^(?=.*[A-Za-z0-9])[A-Za-z0-9.+\-() ]{1,64}$/;
const GITHUB = /^[A-Za-z\d](?:[A-Za-z\d]|-(?=[A-Za-z\d])){0,38}$/;
const text = (v, max) => typeof v === 'string' && v.trim() === v && v.length > 0 && [...v].length <= max && !/[\u0000-\u001f\u007f]/.test(v);
function https(v) {
  if (typeof v !== 'string' || v.length > 2048) return false;
  try { const u = new URL(v); return u.protocol === 'https:' && !!u.hostname && !u.username && !u.password; } catch { return false; }
}
const sameSet = (a = [], b = []) => a.length === b.length && [...a].sort().join('\n') === [...b].sort().join('\n');

// What shard and connector entries share
function checkCommon(e, file, fields, bad) {
  for (const k of Object.keys(e)) if (!fields.includes(k)) bad(`unknown field "${k}"`);
  if (typeof e.id !== 'string' || !ID.test(e.id)) bad('"id": lowercase letters, digits and hyphens, at most 64');
  else if (file && path.basename(file) !== `${e.id}.json`) bad(`the file must be named ${e.id}.json`);
  if (!text(e.name, 60)) bad('"name": text of up to 60 characters');
  if (!text(e.author, 60)) bad('"author": text of up to 60 characters');
  if (!text(e.description, 160)) bad('"description": text of up to 160 characters');
  if (e.icon !== undefined && !text(e.icon, 16)) bad('"icon": an emoji or a letter');
  if (typeof e.version !== 'string' || !VERSION.test(e.version)) bad('"version": like "1.2.3"');
  if (e.minAppVersion !== undefined && (typeof e.minAppVersion !== 'string' || !VERSION.test(e.minAppVersion))) bad('"minAppVersion": like "0.5.0"');
  if (typeof e.license !== 'string' || !LICENSE.test(e.license)) bad('"license": an SPDX identifier such as "MIT", or "LicenseRef-Proprietary"');
  if (e.url !== undefined && !https(e.url)) bad('"url": an https:// address');
  if (!Array.isArray(e.tags) || !e.tags.length || e.tags.length > 3 || e.tags.some((t) => !TAGS.includes(t))) bad(`"tags": one to three of ${TAGS.join(', ')}`);
  if (e.screenshot !== undefined) {
    if (typeof e.screenshot !== 'string' || !/^screenshots\/[a-z0-9-]{1,64}\.(png|webp|jpg)$/.test(e.screenshot)) bad('"screenshot": "screenshots/<id>.png" (or .webp, .jpg)');
    else {
      const f = path.join(ROOT, e.screenshot);
      if (!fs.existsSync(f)) bad(`"screenshot": ${e.screenshot} is missing`);
      else if (fs.statSync(f).size > MAX_SCREENSHOT) bad(`"screenshot": ${e.screenshot} is over 500 KB`);
    }
  }
}

function checkDownload(d, bad) {
  if (!d || typeof d !== 'object' || Array.isArray(d)) return bad('"download": { "url", "sha256", "size" }');
  for (const k of Object.keys(d)) if (!['url', 'sha256', 'size'].includes(k)) bad(`"download": unknown field "${k}"`);
  if (!https(d.url)) bad('"download.url": an https:// address of the .libreshard file');
  if (typeof d.sha256 !== 'string' || !SHA256.test(d.sha256)) bad('"download.sha256": 64 lowercase hex characters (sha256sum of the file)');
  if (!Number.isInteger(d.size) || d.size <= 0 || d.size > MAX_BYTES) bad('"download.size": the file\'s size in bytes, up to 50 MB');
}

// The fields of one shard entry. Returns a list of problems (empty when it's fine).
export function checkEntry(e, file) {
  const errors = [];
  const bad = (m) => errors.push(m);
  if (!e || typeof e !== 'object' || Array.isArray(e)) return ['must be a JSON object'];
  checkCommon(e, file, FIELDS, bad);
  if (!Array.isArray(e.keys) || !e.keys.length || e.keys.length > 300 || e.keys.some((k) => typeof k !== 'string' || !k || k.length > 64)) bad('"keys": the manifest\'s permissions.keys');
  if (e.apps !== undefined && (!Array.isArray(e.apps) || e.apps.length > 20 || e.apps.some((a) => !text(a, 100)))) bad('"apps": the manifest\'s apps');
  if (e.paid !== undefined && typeof e.paid !== 'boolean') bad('"paid": true or false');
  if (e.paid) {
    if (!text(e.price, 40)) bad('"price": text such as "4 USD" or "Pay what you want"');
    if (!https(e.buyUrl)) bad('"buyUrl": the https:// page where it is sold');
  } else {
    if (e.price !== undefined || e.buyUrl !== undefined) bad('"price" and "buyUrl" are only for paid shards ("paid": true)');
    checkDownload(e.download, bad);
  }
  return errors;
}

// The fields of one connector entry
export function checkConnectorEntry(e, file) {
  const errors = [];
  const bad = (m) => errors.push(m);
  if (!e || typeof e !== 'object' || Array.isArray(e)) return ['must be a JSON object'];
  checkCommon(e, file, CONNECTOR_FIELDS, bad);
  if (typeof e.github !== 'string' || !GITHUB.test(e.github)) bad('"github": your GitHub account (the login, without @)');
  if (!https(e.source)) bad('"source": the https:// address of the connector\'s code (its repository, at this version)');
  if (!Array.isArray(e.connect) || e.connect.length > 20 || e.connect.some((c) => !text(c, 300))) bad('"connect": the manifest\'s connect, as written there ([] if none)');
  if (e.files !== undefined && (!Number.isInteger(e.files) || e.files < 0 || e.files > 5)) bad('"files": how many entries the manifest\'s files has (0–5)');
  checkDownload(e.download, bad);
  return errors;
}

async function fetchFile(e) {
  const res = await fetch(e.download.url, { headers: { 'User-Agent': 'LibreShard gallery check' } });
  if (!res.ok) return { errors: [`download: the server answered ${res.status}`] };
  const buf = Buffer.from(await res.arrayBuffer());
  const errors = [];
  if (buf.length !== e.download.size) errors.push(`download: ${buf.length} bytes, the entry says ${e.download.size}`);
  const sha = crypto.createHash('sha256').update(buf).digest('hex');
  if (sha !== e.download.sha256) errors.push(`download: sha256 is ${sha}, the entry says ${e.download.sha256}`);
  return { buf, errors };
}

// Runs a downloaded file through LibreShard's installer: fn(prepared, errors) compares it
async function withPrepared(buf, libreshard, fn) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gallery-check-'));
  const file = path.join(dir, 'entry.libreshard');
  fs.writeFileSync(file, buf);
  let prepared;
  const errors = [];
  try {
    const appVersion = JSON.parse(fs.readFileSync(path.join(libreshard.dir, 'package.json'), 'utf8')).version;
    prepared = await libreshard.installer.prepare(file, { appVersion });
    if (!prepared.ok) return prepared.errors.map((m) => `LibreShard refuses the file: ${m}`);
    await fn(prepared, errors);
  } finally {
    prepared?.cleanup?.();
    fs.rmSync(dir, { recursive: true, force: true });
  }
  return errors;
}

const comparer = (errors) => (field, a, b) => { if (a !== b) errors.push(`"${field}" is ${JSON.stringify(b)} in the entry but ${JSON.stringify(a)} in the manifest`); };
function compareCommon(m, e, want) {
  want('id', m.id, e.id);
  want('version', m.version, e.version);
  want('name', m.name, e.name);
  want('author', m.author, e.author);
  if (m.icon !== undefined || e.icon !== undefined) want('icon', m.icon, e.icon);
  if (m.minAppVersion !== undefined || e.minAppVersion !== undefined) want('minAppVersion', m.minAppVersion, e.minAppVersion);
  if (m.license !== undefined) want('license', m.license, e.license);
  if (m.url !== undefined && e.url !== undefined) want('url', m.url, e.url);
}

// Downloads a shard entry's file and checks it against the entry with LibreShard's own code
async function checkFile(e, libreshard) {
  const { buf, errors } = await fetchFile(e);
  if (errors.length) return errors;
  return withPrepared(buf, libreshard, (prepared, out) => {
    if (prepared.kind === 'connector') { out.push('the file is a connector: list it in connectors/, not shards/'); return; }
    const m = prepared.manifest;
    compareCommon(m, e, comparer(out));
    if (!sameSet(m.keys, e.keys)) out.push('"keys" must be exactly the manifest\'s permissions.keys (normalized: ' + m.keys.join(', ') + ')');
    if (!sameSet(m.apps || [], e.apps || [])) out.push('"apps" must be exactly the manifest\'s apps');
    // What the reviewer should look at
    const risk = libreshard.manifest.classifyKeys(m.keys);
    console.log(`  ${e.id} ${e.version}: ${m.keys.length} keys, ${prepared.size.files} files, ${prepared.size.bytes} bytes`);
    if (risk.dangerous.length) console.log(`  system shortcuts: ${risk.dangerous.join(', ')}`);
    if (risk.canType) console.log('  can type text and press Enter');
    if (risk.warning) console.log('  WARNING: system shortcuts and typing together: review carefully');
  });
}

// Every .js and .mjs file in a folder: [{ rel, text }]
function scripts(root) {
  const out = [];
  const walk = (dir) => {
    for (const d of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, d.name);
      if (d.isDirectory()) walk(p);
      else if (d.isFile() && /\.m?js$/i.test(d.name)) out.push({ rel: path.relative(root, p).split(path.sep).join('/'), text: fs.readFileSync(p, 'utf8') });
    }
  };
  walk(root);
  return out.sort((a, b) => a.rel.localeCompare(b.rel));
}

// The code a reviewer reads must be readable: no line longer than MAX_LINE characters. Returns the
// problems.
export function checkReadable(files) {
  const errors = [];
  for (const f of files) {
    const lines = f.text.split('\n');
    const long = lines.findIndex((l) => l.length > MAX_LINE);
    if (long >= 0) errors.push(`${f.rel} looks minified (line ${long + 1} has ${lines[long].length} characters): the gallery lists readable code only`);
  }
  return errors;
}

// Downloads a connector entry's file and checks it against the entry; prints what the reviewer
// should look at: where it connects, what it reads, its secrets, actions and state, and its code
async function checkConnectorFile(e, libreshard) {
  const { buf, errors } = await fetchFile(e);
  if (errors.length) return errors;
  return withPrepared(buf, libreshard, (prepared, out) => {
    if (prepared.kind !== 'connector') { out.push('the file is a shard: list it in shards/, not connectors/'); return; }
    const m = prepared.manifest;
    compareCommon(m, e, comparer(out));
    const connect = m.connect.map((d) => d.text);
    if (!sameSet([...new Set(connect)], [...new Set(e.connect)])) out.push(`"connect" must be exactly the manifest's connect: ${JSON.stringify(connect)}`);
    if ((e.files || 0) !== m.files.length) out.push(`"files" must be ${m.files.length}, the manifest's files`);
    const code = scripts(prepared.root);
    out.push(...checkReadable(code));
    const secrets = m.settings.filter((s) => s.type === 'secret').map((s) => s.id);
    const bytes = code.reduce((n, f) => n + Buffer.byteLength(f.text), 0);
    console.log(`  ${e.id} ${e.version}: ${m.actions.length} actions, ${m.state.length} state keys, ${prepared.size.files} files, ${prepared.size.bytes} bytes`);
    for (const d of m.connect) console.log(`  connects to ${d.text} (${d.kind === 'user' ? 'an address the user types' : d.kind === 'lan' ? 'the user\'s network' : d.kind === 'local' ? 'this PC' : 'THE INTERNET'})`);
    for (const f of m.files) console.log(`  reads a ${f.type}: ${f.id}`);
    if (secrets.length) console.log(`  secrets: ${secrets.join(', ')}`);
    console.log(`  code to read: ${code.map((f) => `${f.rel} (${f.text.split('\n').length} lines)`).join(', ')}; ${bytes} bytes`);
  });
}

// A pull request's author must be the GitHub account a connector entry names, for every connector
// entry it adds or changes; the account itself only changes through a maintainer. Maintainers may
// publish for anyone. `before(file)` gives the entry on the base branch (or null).
export function checkAuthors(changed, { author, association, before }) {
  const errors = [];
  if (MAINTAINERS.includes(association)) return errors;
  for (const { file, entry } of changed) {
    const old = before(file);
    // GitHub logins are case-insensitive
    if (old && String(old.github).toLowerCase() !== String(entry.github).toLowerCase()) errors.push(`${file}: the GitHub account can only be changed by a maintainer`);
    else if (String(entry.github).toLowerCase() !== author.toLowerCase()) errors.push(`${file}: names the GitHub account "${entry.github}", but this pull request comes from "${author}"`);
  }
  return errors;
}

function readEntries(folder) {
  const dir = path.join(ROOT, folder);
  return (fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort() : []).map((f) => {
    const rel = `${folder}/${f}`;
    try { return { rel, f, entry: JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')) }; } catch (err) { return { rel, f, error: `not valid JSON (${err.message})` }; }
  });
}

// The entry as it is on the base branch, or null
function baseEntry(rel, baseRef) {
  try { return JSON.parse(execFileSync('git', ['show', `${baseRef}:${rel}`], { cwd: ROOT, encoding: 'utf8', stdio: ['ignore', 'pipe', 'ignore'] })); } catch { return null; }
}

async function main() {
  const download = process.argv.includes('--download');
  const authors = process.argv.includes('--authors');
  let libreshard = null;
  if (download) {
    const appDir = process.env.LIBRESHARD_DIR;
    if (!appDir) throw new Error('--download needs LIBRESHARD_DIR (a LibreShard checkout with npm ci done)');
    const require = createRequire(path.join(path.resolve(appDir), 'package.json'));
    libreshard = { dir: path.resolve(appDir), installer: require('./installer.js'), manifest: require('./manifest.js') };
  }
  let failed = 0;
  let count = 0;
  for (const [folder, check, checkDownloaded] of [['shards', checkEntry, checkFile], ['connectors', checkConnectorEntry, checkConnectorFile]]) {
    const ids = new Set();
    for (const { rel, f, entry: e, error } of readEntries(folder)) {
      count++;
      const errors = error ? [error] : check(e, f);
      if (!error && e?.id && ids.has(e.id)) errors.push('another entry has the same id');
      if (!error) ids.add(e?.id);
      if (!errors.length && download && !e.paid) errors.push(...await checkDownloaded(e, libreshard));
      if (errors.length) {
        failed++;
        console.log(`✖ ${rel}`);
        for (const m of errors) console.log(`  - ${m}`);
      } else {
        console.log(`✔ ${rel}`);
      }
    }
  }
  if (authors) {
    const { PR_AUTHOR: author, PR_ASSOCIATION: association, BASE_REF: baseRef } = process.env;
    if (!author || !baseRef) throw new Error('--authors needs PR_AUTHOR and BASE_REF');
    const changed = readEntries('connectors').filter((x) => x.entry && JSON.stringify(baseEntry(x.rel, baseRef)) !== JSON.stringify(x.entry))
      .map((x) => ({ file: x.rel, entry: x.entry }));
    const errors = checkAuthors(changed, { author, association, before: (rel) => baseEntry(rel, baseRef) });
    if (errors.length) {
      failed++;
      console.log('✖ who publishes');
      for (const m of errors) console.log(`  - ${m}`);
    } else if (changed.length) {
      console.log(`✔ who publishes: ${MAINTAINERS.includes(association) ? 'a maintainer' : author}`);
    }
  }
  console.log(`${count} entries, ${failed} with problems`);
  process.exitCode = failed ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(path.join(ROOT, 'tools', 'check.mjs'))) {
  main().catch((e) => { console.error(e.message); process.exitCode = 1; });
}
