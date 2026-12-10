// A local stand-in database alone, for psql: PGlite loaded from a snapshot (tests/scale/db.mjs, prove-bundle --keep),
// served on 127.0.0.1 by @electric-sql/pglite-socket, one connection at a time, nothing hosted (cycle 32: proving
// scripts/go-live-migrate.sh's part 4 the way it runs on live, file by file through psql). On SIGTERM or SIGINT it
// keeps the state with --dump.
//
//   node tests/scale/pg-socket.mjs --from <in.tar> --port 54762 [--dump <out.tar>]
//   then: psql "postgresql://postgres@127.0.0.1:54762/postgres"
import { readFileSync, writeFileSync } from 'node:fs';
import { PGlite } from '@electric-sql/pglite';
import { PGLiteSocketServer } from '@electric-sql/pglite-socket';
import { pgcrypto } from '@electric-sql/pglite/contrib/pgcrypto';
import { uuid_ossp } from '@electric-sql/pglite/contrib/uuid_ossp';
import { btree_gist } from '@electric-sql/pglite/contrib/btree_gist';
import { citext } from '@electric-sql/pglite/contrib/citext';
import { pg_trgm } from '@electric-sql/pglite/contrib/pg_trgm';

const args = process.argv.slice(2);
const opt = (name) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : null; };
const from = opt('--from');
const port = Number(opt('--port') || 54762);
const dump = opt('--dump');
if (!from) throw new Error('--from <snapshot.tar> is needed.');

const db = await PGlite.create({ loadDataDir: new Blob([readFileSync(from)]), extensions: { pgcrypto, uuid_ossp, btree_gist, citext, pg_trgm } });
const socket = new PGLiteSocketServer({ db, port, host: '127.0.0.1', maxConnections: 1 });
await socket.start();
console.log(`database ready on ${port}`);

const stop = async () => {
  await socket.stop().catch(() => {});
  if (dump) { writeFileSync(dump, Buffer.from(await (await db.dumpDataDir('none')).arrayBuffer())); console.log(`kept the state at ${dump}`); }
  await db.close().catch(() => {});
  process.exit(0);
};
process.on('SIGTERM', stop);
process.on('SIGINT', stop);
