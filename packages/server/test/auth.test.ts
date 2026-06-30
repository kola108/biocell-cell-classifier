import { test } from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { loadUsers, safeEqual } from '../src/users.js';
import { JwtAuthService } from '../src/auth-service.js';
import { FileUserService } from '../src/user-service.js';

const SECRET = 'test-secret-at-least-16-chars';

async function withUsersFile(content: unknown, fn: (file: string) => Promise<void>): Promise<void> {
  const dir = await mkdtemp(join(tmpdir(), 'biocell-users-'));
  const file = join(dir, 'users.json');
  await writeFile(file, JSON.stringify(content), 'utf8');
  try {
    await fn(file);
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

test('safeEqual compares in constant time', () => {
  assert.equal(safeEqual('abc', 'abc'), true);
  assert.equal(safeEqual('abc', 'abd'), false);
  assert.equal(safeEqual('abc', 'abcd'), false);
});

test('loadUsers validates the file shape', async () => {
  await withUsersFile([{ username: 'a', password: 'b', role: 'admin' }], async (file) => {
    const users = await loadUsers(file);
    assert.equal(users.length, 1);
    assert.equal(users[0]?.role, 'admin');
  });
  await withUsersFile([{ username: 'a', role: 'wizard' }], async (file) => {
    await assert.rejects(() => loadUsers(file), /Invalid users file/);
  });
});

async function userService(file: string): Promise<FileUserService> {
  const svc = new FileUserService(file);
  await svc.init();
  return svc;
}

test('JwtAuthService issues a token that verifies back to the user', async () => {
  await withUsersFile([{ username: 'mama', password: 'demo-admin-pw', role: 'admin' }], async (file) => {
    const auth = new JwtAuthService(await userService(file), SECRET, 3600);

    const ok = await auth.login('mama', 'demo-admin-pw');
    assert.ok(ok);
    assert.equal(ok.user.role, 'admin');

    const verified = await auth.verify(ok.token);
    assert.deepEqual(verified, { username: 'mama', role: 'admin' });
  });
});

test('JwtAuthService rejects bad credentials and bad tokens', async () => {
  await withUsersFile([{ username: 'user1', password: 'user1', role: 'user' }], async (file) => {
    const auth = new JwtAuthService(await userService(file), SECRET, 3600);

    assert.equal(await auth.login('user1', 'wrong'), null);
    assert.equal(await auth.login('ghost', 'x'), null);
    assert.equal(await auth.verify('not-a-jwt'), null);

    // A token signed with a different secret must not verify.
    const other = new JwtAuthService(await userService(file), 'a-totally-different-secret', 3600);
    const foreign = await other.login('user1', 'user1');
    assert.ok(foreign);
    assert.equal(await auth.verify(foreign.token), null);
  });
});

test('FileUserService creates, updates, deletes and verifies users (persisted + hashed)', async () => {
  await withUsersFile([{ username: 'mama', password: 'demo-admin-pw', role: 'admin' }], async (file) => {
    const svc = await userService(file);
    assert.deepEqual(svc.list(), [{ username: 'mama', role: 'admin', credits: 0 }]);

    assert.ok(await svc.create('bob', 'secret', 'user', 200));
    assert.equal(await svc.create('bob', 'again', 'user', 0), null); // duplicate
    assert.ok(await svc.verify('bob', 'secret'));

    await svc.update('bob', { password: 'newpass', role: 'admin', credits: 500 });
    assert.equal(await svc.verify('bob', 'secret'), null);
    assert.deepEqual(await svc.verify('bob', 'newpass'), { username: 'bob', role: 'admin', credits: 500 });

    assert.equal(await svc.remove('bob'), true);
    assert.equal(await svc.remove('bob'), false);

    // New users are persisted as bcrypt hashes (reload from disk).
    await svc.create('carol', 'carolpass', 'user', 0);
    const reloaded = await loadUsers(file);
    assert.ok(reloaded.find((u) => u.username === 'carol')?.password.startsWith('$2'));
  });
});
