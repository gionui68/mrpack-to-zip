# mrpack to ZIP

Convert a Modrinth `.mrpack` modpack into a normal ZIP with every mod already downloaded. Import the ZIP into CurseForge, Prism Launcher or MultiMC, or copy it onto a server.

**Convert in your browser, no install:** [mctoolbox.net/mrpack-to-zip](https://mctoolbox.net/mrpack-to-zip)

This repository is a small command line tool and Node.js library that does the same job on your own machine.

## Why

A `.mrpack` file does not contain the mods. It holds a `modrinth.index.json` list with download links and hashes, plus config overrides. Launchers other than the Modrinth App and Prism cannot read it. This tool downloads every listed file, applies the overrides in the right order and writes a plain folder structure in a ZIP:

```
mods/
config/
resourcepacks/
shaderpacks/
options.txt
```

## Usage

Requires Node.js 18 or newer.

```bash
git clone https://github.com/gionui68/mrpack-to-zip.git
cd mrpack-to-zip
npm install
```

Convert a file you downloaded:

```bash
node bin/cli.js "Fabulously Optimized 6.4.0.mrpack"
```

Or let it fetch the newest version of a Modrinth modpack by its slug:

```bash
node bin/cli.js --project fabulously-optimized
```

Build a server bundle (client-only mods left out, `server-overrides/` applied, setup notes added):

```bash
node bin/cli.js pack.mrpack --server -o my-server.zip
```

Any file that cannot be downloaded is listed with its mirrors in `FAILED_DOWNLOADS.txt` inside the ZIP.

## What it handles

- `overrides/`, then `client-overrides/` or `server-overrides/`, in the order the Modrinth format defines
- The `env` field, so `--server` drops mods marked unsupported on the server
- Several download mirrors per file, tried in order
- Unsafe paths: absolute paths and `..` are rejected, so a pack cannot write outside its folder

## As a library

```js
import { readFileSync, writeFileSync } from 'node:fs';
import { mrpackToZip } from 'mrpack-to-zip';

const result = await mrpackToZip(readFileSync('pack.mrpack'), { target: 'launcher' });
writeFileSync(result.fileName, result.zip);
console.log(result.summary);
```

`fetchModrinthPack(slug)` downloads the newest `.mrpack` of a project.

## The other direction

Have a CurseForge ZIP and need a `.mrpack`? Use [zip-to-mrpack](https://github.com/gionui68/zip-to-mrpack) or the [online ZIP to mrpack converter](https://mctoolbox.net/zip-to-mrpack).

## Tests

```bash
npm test
```

## More Minecraft tools

Part of [MC Toolbox](https://mctoolbox.net): free Minecraft tools such as a [crash report analyzer](https://mctoolbox.net/crash-report-analyzer), command generators, schematics and pixel art patterns.

Every tool, grouped by task, is listed in [Awesome Minecraft Online Tools](https://github.com/gionui68/awesome-minecraft-online-tools).

## License

MIT
