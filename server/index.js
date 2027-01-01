import { chownSync, mkdirSync, readdirSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { openStore } from './store.js';
import { startBackups } from './backup.js';
import { createApp } from './app.js';
import { hashPassword, newId, newPassword } from './auth.js';
import { emailOf } from '../shared/core.js';
import { seed, SAMPLE_LOGINS } from '../shared/seed.js';

const env = process.env, port = Number(env.PORT) || 3000, secure = env.NODE_ENV === 'production';
const file = env.DB_FILE || 'data/platform.db', folder = dirname(file);
mkdirSync(folder, { recursive: true });

// Hosts mount the data disk as root. Take ownership of it, then give up root before doing anything else.
if (env.RUN_AS && process.getuid?.() === 0) {
  const id = Number(env.RUN_AS);
  chownSync(folder, id, id);
  for (const name of readdirSync(folder, { recursive: true })) if (!String(name).startsWith('lost+found')) chownSync(join(folder, String(name)), id, id);
  process.setgroups([id]); process.setgid(id); process.setuid(id);
}
const store = openStore(file);

if (!store.all('users').length) {
  if (secure && !env.ADMIN_EMAIL) { console.error('Set ADMIN_EMAIL, so the first admin can sign in.'); process.exit(1); }
  if (env.SAMPLE_DATA === '1') {
    if (secure) { console.error('Refusing to load sample logins in production.'); process.exit(1); }
    await seed(store, { newId, hashPassword });
    console.log('\nSample data loaded. Sign in with:');
    for (const l of SAMPLE_LOGINS) console.log(`  ${`${l.title} (${l.access})`.padEnd(26)} ${l.email.padEnd(28)} ${l.password}`);
  } else {
    const email = emailOf(env.ADMIN_EMAIL || 'admin@example.com'), password = env.ADMIN_PASSWORD || newPassword(), id = newId();
    if (password.length < 10) { console.error('ADMIN_PASSWORD needs at least 10 characters.'); process.exit(1); }
    const hash = await hashPassword(password);
    store.tx(() => { store.put('users', { id, name: env.ADMIN_NAME || 'Admin', email, role: 'admin', clientId: null, active: true, mustChange: true, createdAt: new Date().toISOString() }); store.put('secrets', { id, hash }); });
    console.log(`\nFirst admin created: ${email}${env.ADMIN_PASSWORD ? '' : `\nOne-time password: ${password}`}`);
  }
}
startBackups(store, join(folder, 'backups'));
const server = createApp(store, { secure, ipHeader: (env.CLIENT_IP_HEADER || '').toLowerCase() });
server.listen(port, () => console.log(`\nTeam workspace  http://localhost:${port}/\nClient portal   http://localhost:${port}/client\n`));
for (const s of ['SIGTERM', 'SIGINT']) process.on(s, () => { server.close(() => { store.close(); process.exit(0); }); server.closeAllConnections(); });
