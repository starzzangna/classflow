import { test } from 'node:test'
import assert from 'node:assert/strict'
import { DatabaseSync } from 'node:sqlite'
import { readFileSync } from 'node:fs'
import { exchange, type Env, ice } from '../server/cloud.ts'
function env() {
  const db = new DatabaseSync(':memory:')
  db.exec(readFileSync('drizzle/0000_rooms.sql', 'utf8'))
  return {
    DB: {
      prepare: (sql: string) => ({
        bind: (...args: string[]) => ({
          first: async () => db.prepare(sql).get(...args),
          run: async () => ({ meta: db.prepare(sql).run(...args) }),
        }),
      }),
    },
  } as unknown as Env
}
test('데모 버전 충돌 재시도와 동시 편집, 만료된 탭 차단', async () => {
  const db = env()
  const a = await exchange(db, { id: null, name: '강사' })
  assert.ok(a.welcome)
  const id = a.welcome.id
  const b = await exchange(db, { id, name: '수강생' })
  assert.ok(b.welcome)
  const alice = { ...a.welcome, name: '강사' }
  const bob = { ...b.welcome, name: '수강생' }
  await Promise.all([
    exchange(db, { ...alice, events: [{ type: 'chat', text: '시작' }] }),
    exchange(db, { ...bob, events: [{ type: 'hand', value: true }] }),
  ])
  const snap = await exchange(db, bob)
  assert.equal(snap.room?.chat.length, 1)
  assert.equal(snap.room?.people[1].hand, true)
  const invalid = await exchange(db, { ...bob, events: [{ type: 'end' }] })
  assert.ok(invalid.error)
  const other = await exchange(db, { id, key: alice.key, name: '강사' })
  assert.equal(other.welcome?.uid, alice.uid)
  assert.ok((await exchange(db, alice)).fatal)
  assert.ok((await exchange(db, { id, key: 'invalid', name: '강사' })).fatal)
})
test('TURN 미설정 시 STUN 단독 사용', async () => {
  assert.deepEqual(await ice(env()), [{ urls: 'stun:stun.cloudflare.com:3478' }])
})
