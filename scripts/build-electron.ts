import esbuild from 'esbuild';
import path from 'node:path';

const root = path.resolve(__dirname, '..');

async function build() {
  const common: esbuild.BuildOptions = {
    bundle: true,
    platform: 'node',
    target: 'node20',
    format: 'cjs',
    sourcemap: true,
    external: ['electron'],
    alias: {
      '@shared': path.join(root, 'src/shared'),
    },
  };

  await Promise.all([
    esbuild.build({
      ...common,
      entryPoints: [path.join(root, 'src/main/index.ts')],
      outfile: path.join(root, 'dist-electron/main/index.js'),
    }),
    esbuild.build({
      ...common,
      entryPoints: [path.join(root, 'src/preload/index.ts')],
      outfile: path.join(root, 'dist-electron/preload/index.js'),
    }),
  ]);

  console.log('[z-console] Electron main & preload built.');
}

build().catch((err) => {
  console.error(err);
  process.exit(1);
});
