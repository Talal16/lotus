// Where customers' photos live. Here: a folder. On Cloudflare: rows in the database (cloudflare/photos.ts).
import type { NextFunction, Response } from 'express';
import { mkdirSync } from 'node:fs';
import { unlink, writeFile } from 'node:fs/promises';
import { join } from 'node:path';

export type Photos = {
  save(file: string, data: Buffer): Promise<void>;
  send(file: string, res: Response, headers: Record<string, string>, next: NextFunction): void;
  remove(file: string): Promise<void>;
};
export function diskPhotos(dir: string): Photos {
  mkdirSync(dir, { recursive: true });
  return {
    save: (file, data) => writeFile(join(dir, file), data),
    send: (file, res, headers, next) => res.sendFile(file, { root: dir, cacheControl: false, headers }, (e) => { if (e) next(e); }),
    remove: (file) => unlink(join(dir, file)).catch(() => {}),
  };
}
