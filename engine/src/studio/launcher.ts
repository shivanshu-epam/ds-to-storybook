/**
 * Opening the app without typing in a terminal.
 *
 * - A file to double-click: ds-sync.command (macOS), ds-sync.cmd (Windows), ds-sync.sh (elsewhere). It runs
 *   `ds-sync studio <folder>` with the same Node and ds-sync that wrote it, so it needs nothing on the PATH.
 * - A note the running app leaves (<home>/studio.json, owner-only): its port, session token, process and folder. A second
 *   double-click finds the app that runs and opens it in the browser, instead of starting another one on the next port.
 */
import { chmodSync, existsSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

export interface Cli { cmd: string; args: string[] }
export interface RunningStudio { port: number; token: string; pid: number; folder: string }

export function launcherFile(dir: string, os: NodeJS.Platform = process.platform): string {
  return join(dir, os === 'darwin' ? 'ds-sync.command' : os === 'win32' ? 'ds-sync.cmd' : 'ds-sync.sh');
}

const sh = (s: string) => `'${s.replace(/'/g, `'\\''`)}'`;
const cmdq = (s: string) => `"${s.replace(/"/g, '""')}"`;

export function launcherScript(o: { folder: string; cli: Cli; os?: NodeJS.Platform }): string {
  const os = o.os ?? process.platform;
  const words = [o.cli.cmd, ...o.cli.args, 'studio', o.folder];
  if (os === 'win32') {
    return ['@echo off', 'rem Opens the ds-sync app in your browser. Double-click it; close this window to stop the app.', words.map(cmdq).join(' '), ''].join('\r\n');
  }
  return [
    '#!/bin/sh',
    '# Opens the ds-sync app in your browser. Double-click it; close this window to stop the app.',
    '# Written by ds-sync (Settings, or "ds-sync launcher"). Safe to delete; write it again after updating ds-sync.',
    `exec ${words.map(sh).join(' ')}`,
    '',
  ].join('\n');
}

/** Writes the launcher into dir (made executable) and returns its path. */
export function writeLauncher(o: { dir: string; folder: string; cli: Cli; os?: NodeJS.Platform }): string {
  mkdirSync(o.dir, { recursive: true });
  const file = launcherFile(o.dir, o.os);
  writeFileSync(file, launcherScript(o), { mode: 0o755 });
  chmodSync(file, 0o755);
  return file;
}

const noteFile = (home: string) => join(home, 'studio.json');

export function recordRunning(home: string, r: RunningStudio): void {
  mkdirSync(home, { recursive: true });
  writeFileSync(noteFile(home), `${JSON.stringify(r)}\n`, { mode: 0o600 });
}

/** Removes the note, if it is this process's own. */
export function clearRunning(home: string, pid = process.pid): void {
  if (readRunning(home)?.pid === pid) rmSync(noteFile(home), { force: true });
}

export function readRunning(home: string): RunningStudio | undefined {
  try {
    const r = JSON.parse(readFileSync(noteFile(home), 'utf8')) as Partial<RunningStudio>;
    return Number.isInteger(r.port) && typeof r.token === 'string' && Number.isInteger(r.pid) && typeof r.folder === 'string' ? (r as RunningStudio) : undefined;
  } catch { return undefined; }
}

const alive = (pid: number) => { try { process.kill(pid, 0); return true; } catch (e) { return (e as NodeJS.ErrnoException).code === 'EPERM'; } };

/** The address of the app already running for this folder (it answers as ds-sync), or undefined. */
export async function findRunning(home: string, folder: string): Promise<string | undefined> {
  const r = readRunning(home);
  if (!r || r.folder !== folder || !alive(r.pid)) return undefined;
  try {
    const res = await fetch(`http://127.0.0.1:${r.port}/plugin/hello`, { signal: AbortSignal.timeout(1500) });
    const d = (await res.json()) as { app?: string };
    if (d.app !== 'ds-sync') return undefined;
  } catch { return undefined; }
  return `http://127.0.0.1:${r.port}/#t=${r.token}`;
}

export const launcherExists = (dir: string) => existsSync(launcherFile(dir));
