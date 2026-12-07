/** Small HTTP helpers shared by the studio's routes. */
import { randomBytes } from 'node:crypto';
import { createWriteStream, mkdirSync, rmSync } from 'node:fs';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { join } from 'node:path';

export class HttpError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export const JSON_LIMIT = 1024 ** 2;
export const UPLOAD_LIMIT = 1024 ** 3;

export async function body(req: IncomingMessage, limit = JSON_LIMIT): Promise<Record<string, unknown>> {
  let size = 0;
  const chunks: Buffer[] = [];
  for await (const c of req) {
    size += (c as Buffer).length;
    if (size > limit) throw new HttpError(413, 'Request too large.');
    chunks.push(c as Buffer);
  }
  if (!size) return {};
  try {
    const v = JSON.parse(Buffer.concat(chunks).toString('utf8')) as unknown;
    if (!v || typeof v !== 'object' || Array.isArray(v)) throw new Error();
    return v as Record<string, unknown>;
  } catch {
    throw new HttpError(400, 'The request body is not a JSON object.');
  }
}

/** Streams a request body to a new file in dir (at most UPLOAD_LIMIT). The caller removes it. */
export async function receiveFile(req: IncomingMessage, dir: string, prefix = 'upload'): Promise<string> {
  const declared = Number(req.headers['content-length'] ?? 0);
  if (declared > UPLOAD_LIMIT) throw new HttpError(413, 'The export is larger than 1 GB.');
  mkdirSync(dir, { recursive: true });
  const tmp = join(dir, `${prefix}-${randomBytes(6).toString('hex')}.zip`);
  try {
    await new Promise<void>((ok, fail) => {
      let size = 0;
      const file = createWriteStream(tmp);
      req.on('data', (c: Buffer) => {
        size += c.length;
        if (size > UPLOAD_LIMIT) { req.destroy(); file.destroy(); fail(new HttpError(413, 'The export is larger than 1 GB.')); }
      });
      req.pipe(file);
      file.on('finish', ok);
      file.on('error', fail);
      req.on('error', fail);
    });
  } catch (err) {
    rmSync(tmp, { force: true });
    throw err;
  }
  return tmp;
}

export const str = (v: unknown, name: string, max = 200): string | undefined => {
  if (v === undefined || v === null || v === '') return undefined;
  if (typeof v !== 'string' || v.length > max) throw new HttpError(400, `${name} must be text (at most ${max} characters).`);
  return v;
};

export const send = (res: ServerResponse, status: number, data: unknown, headers: Record<string, string> = {}) => {
  res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store', ...headers });
  res.end(JSON.stringify(data));
};
