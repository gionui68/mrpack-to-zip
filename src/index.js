import JSZip from 'jszip';

export const USER_AGENT = 'mrpack-to-zip (github.com/gionui68/mrpack-to-zip)';

/** Files marked "unsupported" on the target side are left out. */
export function shouldIncludeFile(env, target) {
  if (!env) return true;
  return (target === 'server' ? env.server : env.client) !== 'unsupported';
}

/** The Modrinth format applies overrides/ first, then the side-specific folder. */
export function overrideLayers(target) {
  return target === 'server' ? ['overrides/', 'server-overrides/'] : ['overrides/', 'client-overrides/'];
}

/** Rejects absolute paths and "..", so a pack cannot write outside its folder. */
export function isSafePath(path) {
  const normalized = String(path || '').replace(/\\/g, '/');
  return Boolean(normalized) && !normalized.startsWith('/') && !/^[a-zA-Z]:\//.test(normalized) && !normalized.split('/').includes('..');
}

export async function readMrpack(buffer) {
  const archive = await JSZip.loadAsync(buffer);
  const indexFile = archive.file('modrinth.index.json');
  if (!indexFile) throw new Error('Invalid .mrpack: modrinth.index.json is missing.');
  const index = JSON.parse(await indexFile.async('string'));
  if (!index || typeof index !== 'object') throw new Error('Could not read modrinth.index.json.');
  return { archive, index };
}

/**
 * Converts a Modrinth .mrpack into a ZIP with every mod downloaded and the
 * overrides applied. Returns the ZIP bytes plus a summary.
 */
export async function mrpackToZip(buffer, { target = 'launcher', fetch: get = globalThis.fetch, onProgress = () => {} } = {}) {
  if (target !== 'launcher' && target !== 'server') throw new Error('target must be "launcher" or "server".');
  const { archive, index } = await readMrpack(buffer);
  const out = new JSZip();
  let unsafe = 0;

  for (const prefix of overrideLayers(target)) {
    for (const [path, entry] of Object.entries(archive.files)) {
      if (entry.dir || !path.startsWith(prefix)) continue;
      const relative = path.slice(prefix.length);
      if (isSafePath(relative)) out.file(relative, await entry.async('uint8array'));
      else unsafe++;
    }
  }

  const files = Array.isArray(index.files) ? index.files : [];
  const sideFiles = files.filter((file) => shouldIncludeFile(file.env, target));
  const wanted = sideFiles.filter((file) => isSafePath(file.path));
  const skipped = files.length - sideFiles.length;
  unsafe += sideFiles.length - wanted.length;
  const failed = [];

  for (let i = 0; i < wanted.length; i++) {
    const file = wanted[i];
    onProgress({ done: i, total: wanted.length, file: file.path });
    let ok = false;
    for (const url of file.downloads || []) {
      try {
        const response = await get(url, { headers: { 'User-Agent': USER_AGENT } });
        if (response.ok) { out.file(file.path, new Uint8Array(await response.arrayBuffer())); ok = true; break; }
      } catch { /* try the next mirror */ }
    }
    if (!ok) failed.push({ path: file.path, urls: file.downloads || [] });
  }
  onProgress({ done: wanted.length, total: wanted.length, file: null });

  if (failed.length) {
    out.file('FAILED_DOWNLOADS.txt', [
      'These files could not be downloaded automatically.',
      'Download them by hand and put them at the listed paths.',
      '',
      ...failed.flatMap((file) => [`File: ${file.path}`, ...file.urls.map((url) => `  URL: ${url}`), '']),
    ].join('\n'));
  }

  const dependencies = index.dependencies || {};
  if (target === 'server') {
    const loader = Object.entries(dependencies).find(([key]) => key !== 'minecraft');
    out.file('SERVER-SETUP.txt', [
      `${index.name || 'Minecraft modpack'} server files`,
      '',
      `Minecraft: ${dependencies.minecraft || 'see the pack page'}`,
      `Loader: ${loader ? `${loader[0]} ${loader[1]}` : 'see the pack page'}`,
      '',
      'This is a bundle of server-compatible files, not a ready-to-run server.',
      'Install the matching Minecraft server and mod loader, then copy these files into the server folder.',
      skipped ? `${skipped} client-only file(s) were left out.` : 'No client-only files were found.',
    ].join('\n'));
  }

  const summary = {
    name: index.name || 'modpack',
    version: index.versionId || '',
    dependencies,
    target,
    totalFiles: files.length,
    included: wanted.length - failed.length,
    skippedForSide: skipped,
    unsafePaths: unsafe,
    failedDownloads: failed.length,
  };
  const zip = await out.generateAsync({ type: 'uint8array', compression: 'DEFLATE', compressionOptions: { level: 6 } });
  const base = String(summary.name).replace(/[^a-zA-Z0-9_\-. ]/g, '').trim() || 'modpack';
  return { zip, fileName: `${base}${target === 'server' ? '-server' : ''}.zip`, summary, failed };
}

/** Downloads the newest .mrpack of a Modrinth modpack (slug or project ID). */
export async function fetchModrinthPack(project, { fetch: get = globalThis.fetch } = {}) {
  const headers = { 'User-Agent': USER_AGENT };
  const response = await get(`https://api.modrinth.com/v2/project/${encodeURIComponent(project)}/version`, { headers });
  if (!response.ok) throw new Error(`Modrinth project "${project}" was not found.`);
  for (const version of await response.json()) {
    const file = (version.files || []).find((item) => item.filename?.endsWith('.mrpack'));
    if (!file) continue;
    const download = await get(file.url, { headers });
    if (!download.ok) throw new Error(`Could not download ${file.filename}.`);
    return { buffer: new Uint8Array(await download.arrayBuffer()), fileName: file.filename };
  }
  throw new Error(`Project "${project}" has no .mrpack file.`);
}
