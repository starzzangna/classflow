import { test } from 'node:test'
import assert from 'node:assert/strict'
import { change, connect, disconnect, room, csv, duration, off, ink } from '../shared/room.ts'
function pair() {
  const r = room('수업', 'host', 0)
  connect(r, 'host', '강사', '1', 0)
  connect(r, 's', '=학생', '2', 5000)
  return r
}
test('공유, 교안 제어, 전체 삭제는 강사만 가능', () => {
  const r = pair()
  for (const type of ['clear', 'slide', 'reset'] as const) {
    assert.equal(change(r, 's', { type }), false)
    assert.equal(change(r, 'host', { type }), true)
  }
  assert.equal(change(r, 's', { type: 'media', flags: { ...off, screen: true } }), false)
})
test('재입장 시 연결이 끊긴 시간을 제외하고 장치와 손들기 상태 초기화', () => {
  const r = pair()
  change(r, 's', { type: 'hand', value: true })
  disconnect(r.people[1], 10000)
  disconnect(r.people[1], 15000)
  connect(r, 's', '새 이름', '3', 20000)
  assert.equal(r.people.length, 2)
  assert.equal(r.people[1].hand, false)
  assert.equal(duration(r.people[1], 23000), 8)
  assert.match(csv(r, 23000), /"'=학생".+,8,참여 중/)
})
test('정원 초과 거절, 강사 복귀 자리 보장', () => {
  const r = pair()
  disconnect(r.people[0])
  for (let i = 0; i < 4; i++) connect(r, String(i), '참여자', '4')
  assert.throws(() => connect(r, 'extra', '초과', '4'))
  connect(r, 'host', '강사', '5')
  assert.equal(r.people.length, 6)
})
test('부적절한 입력을 거절하고 채팅 100개만 유지', () => {
  const r = pair()
  assert.equal(change(r, 's', { type: 'move', point: [921, 0], index: 1 }), false)
  assert.equal(change(r, 's', { type: 'draw', color: ink[0], points: [[0, Number.NaN]] }), false)
  assert.equal(change(r, 's', { type: 'chat', text: ' '.repeat(400) }), false)
  for (let i = 0; i < 105; i++) change(r, 's', { type: 'chat', text: String(i) })
  assert.equal(r.chat.length, 100)
  assert.equal(r.chat[0].text, '5')
})
test('실행 취소는 자신의 최근 획만 제거', () => {
  const r = pair()
  for (const id of ['host', 's']) change(r, id, { type: 'draw', color: ink[0], points: [[1, 2]] })
  change(r, 'host', { type: 'undo' })
  assert.deepEqual(
    r.lines.map((l) => l.author),
    ['s'],
  )
})
