#!/usr/bin/env node
import { readFileSync, writeFileSync } from 'node:fs';
import { basename, join } from 'node:path';
import { fetchModrinthPack, mrpackToZip } from '../src/index.js';

const args = process.argv.slice(2);
const flag = (name) => args.includes(name);
const option = (name) => { const at = args.indexOf(name); return at >= 0 ? args[at + 1] : undefined; };
const input = args.find((arg, i) => !arg.startsWith('-') && !['-o', '--out', '--project'].includes(args[i - 1]));
const project = option('--project');

if (flag('-h') || flag('--help') || (!input && !project)) {
  console.log(`Usage:
  mrpack-to-zip <pack.mrpack> [--server] [-o output.zip]
  mrpack-to-zip --project <modrinth-slug> [--server] [-o output.zip]

Downloads every mod listed in a Modrinth .mrpack and writes a normal ZIP
you can import into CurseForge, Prism, MultiMC or copy to a server.
  --server  keep only server-side files and add SERVER-SETUP.txt

Prefer the browser, no install? https://mctoolbox.net/mrpack-to-zip`);
  process.exit(input || project || flag('-h') || flag('--help') ? 0 : 1);
}

try {
  const source = project ? await fetchModrinthPack(project) : { buffer: readFileSync(input), fileName: basename(input) };
  console.log(`Converting ${source.fileName}...`);
  const result = await mrpackToZip(source.buffer, {
    target: flag('--server') ? 'server' : 'launcher',
    onProgress: ({ done, total, file }) => {
      if (file && process.stdout.isTTY) process.stdout.write(`\r  ${done + 1}/${total} ${basename(file).slice(0, 60).padEnd(60)}`);
    },
  });
  if (process.stdout.isTTY) process.stdout.write('\n');
  const output = option('-o') || option('--out') || join(process.cwd(), result.fileName);
  writeFileSync(output, result.zip);
  const s = result.summary;
  console.log(`Saved ${output}`);
  console.log(`${s.name} ${s.version}: ${s.included} file(s) included, ${s.skippedForSide} skipped for this side, ${s.failedDownloads} failed.`);
  if (s.failedDownloads) console.log('See FAILED_DOWNLOADS.txt inside the ZIP for the files to fetch by hand.');
} catch (error) {
  console.error(error.message);
  process.exit(1);
}
