import { spawnSync } from 'node:child_process';

/**
 * Process helpers that behave the same on Linux/macOS (CI, most sessions) and native Windows
 * (orchestration/SETUP-WINDOWS.md).
 *
 * - `pnpm`, `npx` and other package-manager shims are `.cmd` files on Windows, which Node starts only through a
 *   shell (spawn without one fails with ENOENT/EINVAL), so spawn options take `shell: IS_WIN`.
 * - A server started `detached` is stopped by killing its process group (`-pid`) on POSIX; Windows has no process
 *   groups, so its process tree is stopped with `taskkill /T /F`, and `detached` (which opens a console there) stays off.
 */
export const IS_WIN = process.platform === 'win32';

/** The Python 3 launcher: `python3` is the Microsoft Store alias stub on Windows. */
export const PYTHON = IS_WIN ? 'python' : 'python3';

/** Stop a child started by spawn and everything it started. */
export function killTree(child, signal = 'SIGTERM') {
  if (!child?.pid) return;
  try {
    if (IS_WIN) spawnSync('taskkill', ['/pid', String(child.pid), '/T', '/F'], { stdio: 'ignore' });
    else process.kill(-child.pid, signal);
  } catch {
    try {
      child.kill(signal);
    } catch {
      /* already gone */
    }
  }
}
