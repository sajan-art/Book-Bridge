import { spawn } from 'node:child_process';

const processes = [
  spawn('npm', ['--workspace', 'server', 'run', 'dev'], { stdio: 'inherit', shell: false }),
  spawn('npm', ['--workspace', 'client', 'run', 'dev'], { stdio: 'inherit', shell: false }),
];

let stopping = false;
function shutdown(code = 0) {
  if (stopping) return;
  stopping = true;
  for (const child of processes) {
    if (!child.killed) {
      child.kill('SIGTERM');
    }
  }
  setTimeout(() => process.exit(code), 300).unref();
}

for (const child of processes) {
  child.on('exit', (code) => {
    if (!stopping && code !== 0) {
      shutdown(code || 1);
    }
  });
}

process.on('SIGINT', () => shutdown(0));
process.on('SIGTERM', () => shutdown(0));
