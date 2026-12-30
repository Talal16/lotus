import { openDb } from './db.ts';
import { createApp, UPLOADS } from './app.ts';
import { seed } from './seed/seed.ts';
import { demoOrders } from './seed/demo.ts';
import { cleanup } from './lib/cleanup.ts';
import { diskPhotos } from './lib/photos.ts';
import { bootstrapAccounts } from './lib/password.ts';

const db = openDb();
if (!db.get('SELECT COUNT(*) n FROM designs')!.n) {
  const r = seed(db);
  console.log(`first run: seeded ${r.designs} designs`);
}
await bootstrapAccounts(db);
demoOrders(db);
const photos = diskPhotos(UPLOADS), tidy = () => cleanup(db, photos).catch((e) => console.error('cleanup', e));
tidy();
setInterval(tidy, 60 * 60_000).unref();
const port = Number(process.env.PORT || 8080);
const server = createApp(db).listen(port, () => console.log(`T-BOX on http://localhost:${port}`));
// a deploy sends SIGTERM: finish what is being answered, then close the database cleanly
for (const s of ['SIGTERM', 'SIGINT'] as const) process.once(s, () => {
  server.close(() => { db.close(); process.exit(0); });
  server.closeIdleConnections();
  setTimeout(() => process.exit(0), 5000).unref();
});
