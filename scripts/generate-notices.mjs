/**
 * Writes public/THIRD_PARTY_NOTICES.txt (T-54.25): the licence texts of every package that ends up
 * in the shipped app — the production dependency tree, the Workbox modules bundled into the service
 * worker, and the Roboto font embedded by pdfmake. Run with `npm run notices` after changing
 * dependencies; a unit test checks that every direct dependency is listed.
 */
import { execSync } from 'node:child_process';
import { existsSync, readdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const root = process.cwd();
/** Type-only packages: they are not part of the shipped code. */
const TYPES_ONLY = new Set(['@types/react', 'csstype']);
/** Workbox modules bundled into the generated service worker (see dist/workbox-*.js). */
const SERVICE_WORKER = [
  'workbox-core',
  'workbox-precaching',
  'workbox-routing',
  'workbox-strategies',
];

function productionPackages() {
  const out = execSync('npm ls --omit=dev --all --parseable', { cwd: root, encoding: 'utf8' });
  const dirs = out
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter((line) => line.includes('node_modules'));
  return [...new Set(dirs)];
}

function licenceText(dir) {
  const file = readdirSync(dir).find((f) => /^(licen[cs]e|copying)(\.(md|txt))?$/i.test(f));
  return file ? readFileSync(join(dir, file), 'utf8').trim() : undefined;
}

function entry(dir) {
  const pkg = JSON.parse(readFileSync(join(dir, 'package.json'), 'utf8'));
  if (TYPES_ONLY.has(pkg.name)) return undefined;
  const rawAuthor = typeof pkg.author === 'string' ? pkg.author : pkg.author?.name;
  const author = rawAuthor?.replace(/\s*<[^>]*>/, '');
  const text =
    licenceText(dir) ??
    `Licence: ${String(pkg.license)} (the package ships no licence file)` +
      (author
        ? `
Copyright: ${author}`
        : '') +
      (pkg.repository
        ? `
Source: ${String(pkg.repository.url ?? pkg.repository)}`
        : '');
  return { name: pkg.name, version: pkg.version, licence: String(pkg.license), text };
}

function robotoEntry() {
  const ofl = readFileSync(
    join(
      root,
      'node_modules/@vitest/istanbul-lib-report/dist/reports/html/assets/readex-pro-license.txt',
    ),
    'utf8',
  );
  const licence = ofl.slice(
    ofl.indexOf('-----------------------------------------------------------'),
  );
  return {
    name: 'Roboto (font embedded in the PDFs, shipped with pdfmake)',
    version: '3.016',
    licence: 'OFL-1.1',
    text: [
      'Copyright 2011 The Roboto Project Authors (https://github.com/googlefonts/roboto-classic)',
      '',
      'This Font Software is licensed under the SIL Open Font License, Version 1.1.',
      'This license is copied below, and is also available with a FAQ at: https://openfontlicense.org',
      '',
      licence.trim(),
    ].join('\n'),
  };
}

const dirs = [
  ...productionPackages(),
  ...SERVICE_WORKER.map((name) => join(root, 'node_modules', name)).filter(existsSync),
];
const entries = dirs
  .map(entry)
  .filter((e) => e !== undefined)
  .sort((a, b) => a.name.localeCompare(b.name));
entries.push(robotoEntry());

const header = [
  'Vermieter-Toolkit — third-party software notices',
  '',
  'The app contains the following open-source software. Each is used under the licence below.',
  '',
  ...entries.map((e) => `- ${e.name} ${e.version} (${e.licence})`),
  '',
].join('\n');
const body = entries
  .map(
    (e) =>
      `${'='.repeat(72)}\n${e.name} ${e.version} — ${e.licence}\n${'='.repeat(72)}\n\n${e.text}\n`,
  )
  .join('\n');
writeFileSync(join(root, 'public/THIRD_PARTY_NOTICES.txt'), `${header}\n${body}`, 'utf8');
console.log(`Wrote ${String(entries.length)} notices.`);
