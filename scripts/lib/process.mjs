import { spawn } from 'node:child_process';
import { once } from 'node:events';

const windows = process.platform === 'win32';

export function start(command, args, options) {
  if (windows && command === 'npm') {
    // This runner passes fixed commands and its own relative report paths to npm.
    const quote = (arg) => (/\s/.test(arg) ? `"${arg}"` : arg);
    return spawn([command, ...args].map(quote).join(' '), {
      ...options,
      shell: true,
      windowsHide: true,
    });
  }
  return spawn(command, args, options);
}

export async function run(command, args, { env, capture = false, allowFailure = false } = {}) {
  const child = start(command, args, {
    env,
    stdio: ['ignore', capture ? 'pipe' : 'inherit', 'inherit'],
  });
  let stdout = '';
  child.stdout?.setEncoding('utf8').on('data', (chunk) => { stdout += chunk; });
  const [code, signal] = await once(child, 'close');
  if (signal || (!allowFailure && code !== 0)) {
    throw new Error(`${command} ${args.join(' ')} exited with ${signal ?? `code ${code}`}`);
  }
  return { stdout, code };
}

export async function stopServer(child) {
  if (!child.pid || child.exitCode !== null || child.signalCode !== null) return;
  const closed = once(child, 'close');
  if (windows) {
    await run('taskkill', ['/pid', String(child.pid), '/T', '/F']);
  } else {
    process.kill(-child.pid, 'SIGTERM');
  }
  await closed;
}
