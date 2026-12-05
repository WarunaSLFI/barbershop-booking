// Builds and starts the hosted demo exactly as the Docker image runs it:
// the Vite build in "hosted-demo" mode, served by the compiled Express API (server/dist/src/railway.js).
import { execSync, spawn } from 'node:child_process';
import { cpSync, rmSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const root = fileURLToPath(new URL('..', import.meta.url));
const server = fileURLToPath(new URL('../server/', import.meta.url));
const run = (command, cwd) => execSync(command, { cwd, stdio: 'inherit' });

run('npm run build -- --mode hosted-demo', root);
run('npm run build', server);

// railway.js serves the client from server/public, like /app/public in the image.
const publicDir = fileURLToPath(new URL('../server/public', import.meta.url));
rmSync(publicDir, { recursive: true, force: true });
cpSync(fileURLToPath(new URL('../dist', import.meta.url)), publicDir, { recursive: true });

const api = spawn('node', ['dist/src/railway.js'], { cwd: server, stdio: 'inherit', env: process.env });
for (const signal of ['SIGINT', 'SIGTERM']) process.once(signal, () => api.kill(signal));
api.on('exit', (code) => process.exit(code ?? 0));
