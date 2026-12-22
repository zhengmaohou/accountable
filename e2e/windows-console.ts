// Pressing Ctrl+C on Windows. Node can't send it: kill("SIGINT") ends the process on the
// spot there, so its own servers would be left running. A real Ctrl+C goes to everything
// sharing a console, so each app gets a console of its own, and Python calls the Windows
// functions Node doesn't have.

import { spawn, spawnSync, type SpawnOptions } from "node:child_process";
import path from "node:path";
import { fileURLToPath } from "node:url";

const PYTHON = path.join(path.dirname(fileURLToPath(import.meta.url)), "..", ".venv", "Scripts", "python.exe");

// A process started in the background can inherit "ignore Ctrl+C", so that's cleared for
// the app. Python itself sits the Ctrl+C out, to report the app's own exit code.
const RUN_LISTENING_FOR_CTRL_C = `
import ctypes, signal, subprocess, sys
ctypes.WinDLL("kernel32").SetConsoleCtrlHandler(None, False)
signal.signal(signal.SIGINT, signal.SIG_IGN)
sys.exit(subprocess.call(sys.argv[1:]))
`;

const PRESS_CTRL_C = `
import ctypes, sys
kernel32 = ctypes.WinDLL("kernel32", use_last_error=True)
kernel32.FreeConsole()
if not kernel32.AttachConsole(int(sys.argv[1])):
    sys.exit(f"Couldn't join the app's console: error {ctypes.get_last_error()}")
kernel32.SetConsoleCtrlHandler(None, True)
if not kernel32.GenerateConsoleCtrlEvent(0, 0):
    sys.exit(f"Couldn't press Ctrl+C: error {ctypes.get_last_error()}")
`;

/** Starts a command in a hidden console of its own. */
export function spawnInOwnConsole(command: string, args: string[], options: SpawnOptions) {
  return spawn(PYTHON, ["-c", RUN_LISTENING_FOR_CTRL_C, command, ...args], { ...options, windowsHide: true });
}

/** Presses Ctrl+C in the console a process is running in. */
export function pressCtrlC(pid: number) {
  const { status, stderr } = spawnSync(PYTHON, ["-c", PRESS_CTRL_C, String(pid)], {
    windowsHide: true,
    encoding: "utf8",
  });
  if (status !== 0) throw new Error(stderr);
}

/** Ends a process and everything it started, for one that didn't stop when asked. */
export function endProcessTree(pid: number) {
  spawnSync("taskkill", ["/pid", String(pid), "/t", "/f"], { windowsHide: true });
}
