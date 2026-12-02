/**
 * Build Script for Production
 * Bundles JS, minifies CSS, optimizes assets
 */

import { build } from 'esbuild';
import { readFile, writeFile, mkdir, cp, rm } from 'fs/promises';
import { join } from 'path';

const DIST_DIR = 'dist';
const PUBLIC_DIR = 'public';
const SRC_DIR = 'src';

async function cleanDist() {
  await rm(DIST_DIR, { recursive: true, force: true });
  await mkdir(DIST_DIR, { recursive: true });
}

async function copyPublicAssets() {
  await cp(PUBLIC_DIR, DIST_DIR, { recursive: true });
}

async function buildJS() {
  await build({
    entryPoints: [join(SRC_DIR, 'main.js')],
    bundle: true,
    outfile: join(DIST_DIR, 'assets/app.js'),
    format: 'esm',
    target: 'es2020',
    minify: true,
    sourcemap: true,
    splitting: true,
    chunkNames: 'assets/[name]-[hash]',
    assetNames: 'assets/[name]-[hash]',
    define: {
      'process.env.NODE_ENV': '"production"'
    }
  });
}

async function buildCSS() {
  const postcss = (await import('postcss')).default;
  const cssnano = (await import('cssnano')).default;
  
  const css = await readFile(join(SRC_DIR, 'styles', 'main.css'), 'utf-8');
  
  // Inline imports (simple approach)
  let processedCss = css;
  const importRegex = /@import\s+['"]([^'"]+)['"]\s*;/g;
  
  while (true) {
    const match = importRegex.exec(processedCss);
    if (!match) break;
    
    const importPath = match[1];
    const fullPath = join(SRC_DIR, 'styles', importPath);
    const importContent = await readFile(fullPath, 'utf-8');
    processedCss = processedCss.replace(match[0], importContent);
  }
  
  const result = await postcss([cssnano({ preset: 'default' })])
    .process(processedCss, { from: undefined });
  
  await mkdir(join(DIST_DIR, 'assets'), { recursive: true });
  await writeFile(join(DIST_DIR, 'assets/styles.css'), result.css);
}

async function updateHTML() {
  const files = ['index.html', 'gallery.html', 'friends.html', 'admin.html'];
  
  for (const file of files) {
    let html = await readFile(join(DIST_DIR, file), 'utf-8');
    
    // Replace module scripts with bundled version
    html = html.replace(
      /<script src="\/src\/services\/supabase\.js"><\/script>/,
      '<script src="https://cdn.jsdelivr.net/npm/@supabase/supabase-js@2"></script>'
    );
    
    // Remove individual module scripts, keep only bundled app.js
    const scriptRegex = /<script src="\/src\/[^"]+"><\/script>\s*/g;
    const matches = html.match(scriptRegex);
    
    if (matches) {
      // Keep only the first script (supabase cdn) and add bundled app
      html = html.replace(scriptRegex, '');
      html = html.replace(
        '</body>',
        '  <script type="module" src="/assets/app.js"></script>\n</body>'
      );
    }
    
    // Update CSS link
    html = html.replace(
      '<link rel="stylesheet" href="/src/styles/main.css">',
      '<link rel="stylesheet" href="/assets/styles.css">'
    );
    
    await writeFile(join(DIST_DIR, file), html);
  }
}

async function build() {
  console.log('🏗️  Starting production build...');
  
  await cleanDist();
  console.log('✓ Cleaned dist directory');
  
  await copyPublicAssets();
  console.log('✓ Copied public assets');
  
  await buildJS();
  console.log('✓ Built JavaScript bundle');
  
  await buildCSS();
  console.log('✓ Built and minified CSS');
  
  await updateHTML();
  console.log('✓ Updated HTML files');
  
  console.log('\n🎉 Build complete! Output in ./dist');
  console.log('📦 Run "npx serve dist" to preview');
}

build().catch(err => {
  console.error('❌ Build failed:', err);
  process.exit(1);
});