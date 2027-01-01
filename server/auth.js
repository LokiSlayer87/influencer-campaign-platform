import { scrypt, randomBytes, timingSafeEqual, createHash, randomInt } from 'node:crypto';
import { promisify } from 'node:util';
import { ApiError, emailOf } from '../shared/core.js';

const derive = promisify(scrypt), cost = { N: 32768, r: 8, p: 1, maxmem: 64 * 1024 * 1024 };
const DAYS = 7, MAX_FAILS = 8, WINDOW = 15 * 60e3;

export async function hashPassword(password) {
  const salt = randomBytes(16);
  return `${salt.toString('hex')}:${(await derive(password, salt, 64, cost)).toString('hex')}`;
}
async function matches(password, stored) {
  const [salt, hash] = stored.split(':');
  return timingSafeEqual(await derive(password, Buffer.from(salt, 'hex'), 64, cost), Buffer.from(hash, 'hex'));
}
export const newId = () => randomBytes(8).toString('hex');
/** Readable one-time password without look-alike characters. */
export const newPassword = () => Array.from({ length: 14 }, (_, i) => (i === 4 || i === 9 ? '-' : 'abcdefghjkmnpqrstuvwxyzABCDEFGHJKMNPQRSTUVWXYZ23456789'[randomInt(55)])).join('');
const digest = (token) => createHash('sha256').update(token).digest('hex');

export function createAuth(store) {
  const { db } = store, decoy = hashPassword(randomBytes(12).toString('hex')), fails = new Map();
  const blocked = (keys) => {
    const t = Date.now();
    for (const [k, f] of fails) if (f.until < t) fails.delete(k);
    return keys.some((k) => (fails.get(k)?.n ?? 0) >= (k.startsWith('ip') ? MAX_FAILS * 5 : MAX_FAILS));
  };
  const miss = (keys) => keys.forEach((k) => fails.set(k, { n: (fails.get(k)?.n ?? 0) + 1, until: Date.now() + WINDOW }));
  const open = (userId) => {
    const token = randomBytes(32).toString('hex');
    db.prepare('DELETE FROM sessions WHERE expires < ?').run(Date.now());
    db.prepare('INSERT INTO sessions VALUES (?, ?, ?)').run(digest(token), userId, Date.now() + DAYS * 864e5);
    return token;
  };
  const revokeAll = (userId) => { db.prepare('DELETE FROM sessions WHERE user_id = ?').run(userId); };

  return {
    maxAge: DAYS * 86400, revokeAll,
    async login({ email, password, portal }, ip) {
      const address = emailOf(email), keys = [`email ${address}`, `ip ${ip}`];
      if (blocked(keys)) throw new ApiError(429, 'Too many attempts. Wait 15 minutes and try again.');
      // Counted before the slow check, so parallel guesses cannot slip under the limit.
      miss(keys);
      const user = store.all('users').find((u) => u.email === address);
      const right = await matches(String(password ?? ''), (user && store.get('secrets', user.id)?.hash) || (await decoy));
      if (!user || !right || !user.active) throw new ApiError(401, 'The email or password is not right.');
      // A good sign-in is not an attempt: clear the address and hand back this one's count for the shared network.
      fails.delete(keys[0]);
      const shared = fails.get(keys[1]);
      if (shared) shared.n--;
      if ((user.role === 'client') !== (portal === 'client')) throw new ApiError(403, user.role === 'client' ? 'This is the team sign-in. Please use the client portal.' : 'This is the client portal. Please use the team sign-in.', { code: 'wrong_door' });
      store.put('users', { ...store.get('users', user.id), lastLogin: new Date().toISOString() });
      return { token: open(user.id), user };
    },
    userFor(token) {
      if (!token) return null;
      const row = db.prepare('SELECT user_id FROM sessions WHERE token = ? AND expires > ?').get(digest(token), Date.now());
      const user = row && store.get('users', row.user_id);
      return user?.active ? user : null;
    },
    logout(token) { if (token) db.prepare('DELETE FROM sessions WHERE token = ?').run(digest(token)); },
    async changePassword(user, { current, next }) {
      const key = [`change ${user.id}`];
      if (blocked(key)) throw new ApiError(429, 'Too many attempts. Wait 15 minutes and try again.');
      miss(key);
      if (!(await matches(String(current ?? ''), store.get('secrets', user.id).hash))) throw new ApiError(400, 'Your current password is not right.');
      if (String(next ?? '').length < 10) throw new ApiError(400, 'Use at least 10 characters.');
      if (next === current) throw new ApiError(400, 'Choose a password you have not just used.');
      const hash = await hashPassword(String(next));
      store.tx(() => { store.put('secrets', { id: user.id, hash }); store.put('users', { ...store.get('users', user.id), mustChange: false }); });
      fails.delete(key[0]); revokeAll(user.id);
      return open(user.id);
    },
  };
}
