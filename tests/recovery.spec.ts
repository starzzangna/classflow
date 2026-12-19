import { test, expect } from '@playwright/test'
import { spawn } from 'node:child_process'
import { once } from 'node:events'
import { WebSocket } from 'ws'
import type { Room, Action } from '../shared/room'
import { change } from '../shared/room'
import { mkdir } from 'node:fs/promises'

async function start(file: string) {
  const server = spawn(process.execPath, ['server/index.ts'], {
    env: { ...process.env, PORT: '0', CLASSFLOW_DB: file },
    windowsHide: true,
  })
  const [line] = await once(server.stdout, 'data')
  const origin = String(line).trim().split(' ')[1]
  const ws = new WebSocket(`${origin.replace('http', 'ws')}/socket`, { origin })
  await once(ws, 'open')
  const queue: string[] = []
  ws.on('message', (v) => {
    queue.push(String(v))
  })
  async function receive() {
    if (!queue.length) await once(ws, 'message')
    return JSON.parse(queue.shift() || '{}')
  }
  return {
    receive,
    send: (v: unknown) => ws.send(JSON.stringify(v)),
    stop: async () => {
      ws.terminate()
      const exit = once(server, 'exit')
      server.kill()
      await exit
    },
  }
}
test('판서 전송량 측정 및 서버 강제 재시작 후 SQLite 복구', async () => {
  const info = test.info()
  await mkdir(info.outputDir, { recursive: true })
  const file = info.outputPath('isolated.db')
  let server = await start(file)
  try {
    server.send({ type: 'enter', id: null, name: '진행자', title: '복구 검증' })
    const { welcome } = await server.receive()
    await server.receive()
    server.send({ type: 'chat', text: '첫 질문을 입력해 주세요.' })
    const r: Room = (await server.receive()).room
    let delta = 0,
      full = 0
    for (let i = 0; i < 30; i++) {
      const action: Action = { type: 'move', index: 1, point: [400 + i, 190 + i] }
      server.send(action)
      const message = await server.receive()
      expect(message.action).toEqual(action)
      change(r, welcome.uid, action)
      full += Buffer.byteLength(JSON.stringify({ room: r }))
      delta += Buffer.byteLength(JSON.stringify(message))
    }
    console.log('판서 이동 30회 JSON 바이트', { full, delta })
    expect(delta).toBeLessThan(full)
    await server.stop()
    server = await start(file)
    server.send({ type: 'enter', id: welcome.id, name: '진행자', key: welcome.key })
    const response = await server.receive()
    expect(response.welcome.uid === welcome.uid).toBe(true)
    const restored: Room = (await server.receive()).room
    expect(restored.host).toBe(welcome.uid)
    expect(restored.people).toHaveLength(1)
    expect(restored.handles).toEqual(r.handles)
    expect(restored.chat).toEqual(r.chat)
    server.send({ type: 'end' })
    expect((await server.receive()).fatal).toContain('종료')
  } finally {
    await server.stop()
  }
})
