import { build as esbuild } from 'esbuild';
import { readFile, writeFile, mkdir, cp, rm, access } from 'fs/promises';
import { join } from 'path';

const DIST = 'dist';
const CSS_VERSION = Date.now();
async function clean() {
  await rm(DIST, { recursive: true, force: true });
  await mkdir(DIST, { recursive: true });
}
async function copySiteFiles() {
  for (const file of ['index.html', 'gallery.html', 'friends.html', 'profile.html', 'admin.html', 'favicon.svg']) {
    await cp(file, join(DIST, file));
  }
  try {
    await access('public');
    await cp('public', DIST, { recursive: true });
  } catch {}
}
async function buildJS() {
  await esbuild({
    entryPoints: ['src/main.js'],
    bundle: true,
    outfile: join(DIST, 'assets/app.js'),
    format: 'esm',
    target: 'es2020',
    minify: true,
    sourcemap: true
  });
}
async function buildCSS() {
  const postcss = (await import('postcss')).default;
  const cssnano = (await import('cssnano')).default;
  let css = await readFile('src/styles/main.css', 'utf8');
  const importPattern = /@import\s+['"]([^'"]+)['"]\s*;/;
  while (importPattern.test(css)) {
    const match = css.match(importPattern);
    const imported = await readFile(join('src/styles', match[1]), 'utf8');
    css = css.replace(match[0], imported);
  }
  const result = await postcss([cssnano({ preset: 'default' })]).process(css, { from: undefined });
  await mkdir(join(DIST, 'assets'), { recursive: true });
  await writeFile(join(DIST, 'assets/styles.css'), result.css);
}
async function updateHTML() {
  for (const file of ['index.html', 'gallery.html', 'friends.html', 'profile.html', 'admin.html']) {
    let html = await readFile(join(DIST, file), 'utf8');
    html = html.replace(/href=(['"])\.\/src\/styles\/main\.css(?:\?[^'\"]*)?\1/g, `href="./assets/styles.css?v=${CSS_VERSION}"`);
    html = html.replace(/src=(['"])\.\/src\/main\.js(?:\?[^'\"]*)?\1/g, 'src="./assets/app.js"');
    await writeFile(join(DIST, file), html);
  }
}
await clean();
await copySiteFiles();
await buildJS();
await buildCSS();
await updateHTML();
console.log('MKRZ build complete: dist/');
