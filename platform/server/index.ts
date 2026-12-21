import { openDb } from './db.ts';
import { createApp } from './app.ts';
import { seed } from './seed/seed.ts';

const db = openDb();
if (!db.get('SELECT COUNT(*) n FROM designs')!.n) {
  const r = seed(db);
  console.log(`first run: seeded ${r.designs} designs`);
}
const port = Number(process.env.PORT || 8080);
createApp(db).listen(port, () => console.log(`T-BOX on http://localhost:${port}`));
