/**
 * Choosing a folder without typing its path: the system's own folder dialog where there is one (macOS Finder, Windows,
 * Linux with zenity), and a plain listing of folders for the app's own browser when there is none.
 */
import { execFile } from 'node:child_process';
import { existsSync, readdirSync, statSync } from 'node:fs';
import { homedir, platform } from 'node:os';
import { dirname, join, resolve } from 'node:path';

export type Picked = { dir: string } | { cancelled: true } | { unavailable: string };

type Exec = (cmd: string, args: string[]) => Promise<{ code: number; stdout: string; stderr: string }>;

const run: Exec = (cmd, args) => new Promise((done) => {
  // No time limit: the dialog waits for the person.
  execFile(cmd, args, { windowsHide: true }, (err, stdout, stderr) => {
    const code = err ? (typeof (err as { code?: unknown }).code === 'number' ? (err as { code: number }).code : 127) : 0;
    done({ code, stdout: String(stdout), stderr: String(stderr) + (err && code === 127 ? err.message : '') });
  });
});

const quoteAs = (s: string) => `"${s.replace(/\\/g, '\\\\').replace(/"/g, '\\"')}"`;

/** The system's folder dialog, starting in `start` (or the home folder). */
export async function pickFolder(o: { start?: string; prompt?: string; os?: string; exec?: Exec } = {}): Promise<Picked> {
  const os = o.os ?? platform();
  const exec = o.exec ?? run;
  const start = o.start && existsSync(o.start) ? resolve(o.start) : homedir();
  const prompt = o.prompt ?? 'Choose the project folder';
  if (os === 'darwin') {
    // Finder comes to the front with the dialog, so it does not open behind the browser.
    const script = `tell application "Finder"\nactivate\nset f to choose folder with prompt ${quoteAs(prompt)} default location (POSIX file ${quoteAs(start)})\nreturn POSIX path of f\nend tell`;
    const r = await exec('osascript', ['-e', script]);
    if (r.code === 0 && r.stdout.trim()) return { dir: r.stdout.trim().replace(/(.)\/$/, '$1') };
    if (/-128|cancel/i.test(r.stderr)) return { cancelled: true };
    return { unavailable: r.stderr.trim().split('\n')[0] || 'The folder dialog did not open.' };
  }
  if (os === 'win32') {
    const ps = `Add-Type -AssemblyName System.Windows.Forms; $d = New-Object System.Windows.Forms.FolderBrowserDialog; $d.Description = ${quoteAs(prompt).replace(/^"|"$/g, "'")}; $d.SelectedPath = '${start.replace(/'/g, "''")}'; if ($d.ShowDialog() -eq 'OK') { $d.SelectedPath } else { 'CANCELLED' }`;
    const r = await exec('powershell.exe', ['-NoProfile', '-STA', '-Command', ps]);
    const out = r.stdout.trim();
    if (r.code === 0 && out === 'CANCELLED') return { cancelled: true };
    if (r.code === 0 && out) return { dir: out };
    return { unavailable: r.stderr.trim().split('\n')[0] || 'The folder dialog did not open.' };
  }
  const r = await exec('zenity', ['--file-selection', '--directory', `--title=${prompt}`, `--filename=${start}/`]);
  if (r.code === 0 && r.stdout.trim()) return { dir: r.stdout.trim() };
  if (r.code === 1) return { cancelled: true };
  return { unavailable: 'No folder dialog on this system (zenity is not installed).' };
}

/** The folders inside `dir` (not hidden ones), for the app's own folder browser. */
export function listFolders(dir?: string): { dir: string; parent: string | null; home: string; folders: string[] } {
  const home = homedir();
  let at = dir ? resolve(dir.replace(/^~(?=$|\/)/, home)) : home;
  while (!existsSync(at) || !statSync(at).isDirectory()) { const up = dirname(at); if (up === at) break; at = up; }
  let folders: string[] = [];
  try {
    folders = readdirSync(at, { withFileTypes: true })
      .filter((e) => !e.name.startsWith('.') && (e.isDirectory() || (e.isSymbolicLink() && (() => { try { return statSync(join(at, e.name)).isDirectory(); } catch { return false; } })())))
      .map((e) => e.name).sort((a, b) => a.localeCompare(b));
  } catch { /* not readable: shown empty */ }
  const parent = dirname(at);
  return { dir: at, parent: parent === at ? null : parent, home, folders };
}
