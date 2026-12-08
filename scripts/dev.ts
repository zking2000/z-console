import { spawn, type ChildProcess } from 'node:child_process';
import esbuild from 'esbuild';
import path from 'node:path';

const root = path.resolve(__dirname, '..');

async function start() {
  let electronProcess: ChildProcess | null = null;
  let viteReady = false;

  const launchElectron = () => {
    if (!viteReady) return;
    if (electronProcess) {
      electronProcess.kill('SIGTERM');
      electronProcess = null;
    }
    const electronBin = path.join(root, 'node_modules/.bin/electron');
    const cleanEnv = { ...process.env, VITE_DEV_SERVER_URL: 'http://localhost:5173' };
    delete cleanEnv.ELECTRON_RUN_AS_NODE;
    electronProcess = spawn(electronBin, ['.'], {
      cwd: root,
      stdio: 'inherit',
      env: cleanEnv,
    });
    electronProcess.on('exit', (code) => {
      if (code !== null && code !== 0) {
        console.log(`[z-console] Electron exited with code ${code}`);
      }
    });
  };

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
    plugins: [
      {
        name: 'restart-electron',
        setup(build) {
          build.onEnd((res) => {
            if (res.errors.length === 0) {
              console.log('[z-console] Rebuilt Electron bundle.');
              launchElectron();
            }
          });
        },
      },
    ],
  };

  const mainCtx = await esbuild.context({
    ...common,
    entryPoints: [path.join(root, 'src/main/index.ts')],
    outfile: path.join(root, 'dist-electron/main/index.js'),
  });

  const preloadCtx = await esbuild.context({
    ...common,
    entryPoints: [path.join(root, 'src/preload/index.ts')],
    outfile: path.join(root, 'dist-electron/preload/index.js'),
  });

  await Promise.all([mainCtx.watch(), preloadCtx.watch()]);

  const viteBin = path.join(root, 'node_modules/.bin/vite');
  const viteProc = spawn(viteBin, ['--port', '5173', '--strictPort'], {
    cwd: root,
    stdio: ['inherit', 'pipe', 'inherit'],
  });

  viteProc.stdout?.on('data', (chunk: Buffer) => {
    const text = chunk.toString();
    process.stdout.write(text);
    if (!viteReady && text.includes('http://localhost:5173')) {
      viteReady = true;
      launchElectron();
    }
  });

  const cleanup = () => {
    electronProcess?.kill('SIGTERM');
    viteProc.kill('SIGTERM');
    void mainCtx.dispose();
    void preloadCtx.dispose();
    process.exit(0);
  };

  process.on('SIGINT', cleanup);
  process.on('SIGTERM', cleanup);
}

start().catch((err) => {
  console.error(err);
  process.exit(1);
});
