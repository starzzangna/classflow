import { createServer } from 'node:http'
import { readFile } from 'node:fs/promises'
import { mkdirSync } from 'node:fs'
import { randomUUID, createHash } from 'node:crypto'
import { DatabaseSync } from 'node:sqlite'
import { WebSocketServer, WebSocket } from 'ws'
import { change, room, connect, disconnect, type Room } from '../shared/room.ts'

const port = Number(process.env.PORT || 4340)
const dev = process.argv.includes('--dev')
mkdirSync('.local', { recursive: true })
const db = new DatabaseSync(process.env.CLASSFLOW_DB || '.local/classes.db')
db.exec('CREATE TABLE IF NOT EXISTS rooms(id TEXT PRIMARY KEY, data TEXT, touched INTEGER)')
const save = db.prepare('INSERT OR REPLACE INTO rooms VALUES (?,?,?)')
const read = db.prepare('SELECT data,touched FROM rooms WHERE id=?')
const drop = db.prepare('DELETE FROM rooms WHERE id=?')
const hash = (key: string) => createHash('sha256').update(key).digest('hex')
type Session = { room: Room; keys: Record<string, string>; clients: Map<string, WebSocket> }
const live = new Map<string, Session>()
function persist(id: string, s: Session) {
  save.run(id, JSON.stringify({ room: s.room, keys: s.keys }), Date.now())
}
function find(id: string) {
  const current = live.get(id)
  if (current) return current
  const row = read.get(id)
  if (!row) return
  const s: Session = { ...JSON.parse(String(row.data)), clients: new Map() }
  for (const p of s.room.people) disconnect(p, Number(row.touched))
  return s
}
function send(ws: WebSocket, data: unknown) {
  if (ws.readyState === WebSocket.OPEN) {
    if (ws.bufferedAmount > 2_000_000) ws.terminate()
    else ws.send(JSON.stringify(data))
  }
}
function broadcast(id: string, s: Session, full = true, action?: unknown, by?: string) {
  persist(id, s)
  for (const ws of s.clients.values()) send(ws, full ? { room: s.room } : { action, by })
}
const server = createServer()
const vite = dev
  ? await (await import('vite')).createServer({
      server: {
        middlewareMode: true,
        hmr: { server },
        fs: {
          deny: ['.env', '.env.*', '*.{crt,pem}', '**/.git/**', '**/.local/**', '**/*.db*', '**/*.sqlite*'],
        },
      },
    })
  : null
const types: Record<string, string> = {
  html: 'text/html;charset=utf-8',
  js: 'text/javascript',
  css: 'text/css',
  svg: 'image/svg+xml',
  woff2: 'font/woff2',
}
server.on('request', async (req, res) => {
  res.setHeader('Referrer-Policy', 'no-referrer')
  res.setHeader('X-Content-Type-Options', 'nosniff')
  res.setHeader('X-Frame-Options', 'DENY')
  if (vite) return vite.middlewares(req, res)
  const file = req.url?.split('?')[0]
  if (!file || !/^\/(flow\.svg|assets\/[\w.-]+)?$/.test(file)) {
    res.writeHead(404).end()
    return
  }
  const path = file === '/' ? '/index.html' : file
  try {
    const body = await readFile(`dist${path}`)
    res
      .writeHead(200, { 'Content-Type': types[path.split('.').pop() || ''] || 'application/octet-stream' })
      .end(body)
  } catch {
    res.writeHead(404).end()
  }
})
// 서버가 갑자기 중단되더라도 출석 시간 손실을 마지막 체크포인트까지로 한정합니다.
setInterval(() => {
  for (const [id, s] of live) persist(id, s)
}, 15000).unref()
const sockets = new WebSocketServer({ noServer: true, maxPayload: 32 * 1024 })
server.on('upgrade', (req, socket, head) => {
  if (req.url !== '/socket') {
    if (!dev) socket.destroy()
    return
  }
  if (!['http://', 'https://'].some((proto) => req.headers.origin === proto + req.headers.host)) {
    socket.destroy()
    return
  }
  sockets.handleUpgrade(req, socket, head, (client) => sockets.emit('connection', client))
})
const alive = new WeakSet<WebSocket>()
setInterval(() => {
  for (const client of sockets.clients) {
    if (!alive.has(client)) {
      client.terminate()
      continue
    }
    alive.delete(client)
    client.ping()
  }
}, 10000).unref()
sockets.on('connection', (ws) => {
  alive.add(ws)
  ws.on('pong', () => alive.add(ws))
  ws.on('error', () => ws.terminate())
  let id = '',
    uid = '',
    s: Session | undefined
  const timer = setTimeout(() => ws.close(4000, 'timeout'), 10000)
  let budget = 120,
    at = Date.now()
  function fail(message: string) {
    send(ws, { fatal: message })
    ws.close(4001)
  }
  ws.on('message', (raw) => {
    if (ws.readyState !== WebSocket.OPEN) return
    const now = Date.now()
    budget = Math.min(120, budget + (now - at) * 0.06)
    at = now
    if (--budget < 0) {
      ws.close(4008)
      return
    }
    try {
      const a = JSON.parse(raw.toString())
      if (!s) {
        if (a?.type !== 'enter' || typeof a.name !== 'string' || !a.name.trim())
          return fail('입장 정보를 확인하세요.')
        const create = a.id === null
        id = create ? randomUUID() : a.id
        if (typeof id !== 'string' || !/^[-0-9a-f]{36}$/.test(id))
          return fail('올바르지 않은 초대 링크입니다.')
        uid = randomUUID()
        const found: Session | undefined = create
          ? {
              room: room(
                String(a.title || '')
                  .trim()
                  .slice(0, 50) || '새 수업',
                uid,
              ),
              keys: {},
              clients: new Map(),
            }
          : find(id)
        if (!found) return fail('종료되었거나 존재하지 않는 수업입니다.')
        const key = a.key || randomUUID()
        if (typeof key !== 'string' || (a.key && !Object.hasOwn(found.keys, hash(key))))
          return fail('복귀 정보를 확인할 수 없습니다.')
        if (a.key) uid = found.keys[hash(key)]
        try {
          connect(found.room, uid, a.name, randomUUID())
        } catch (e) {
          return fail((e as Error).message)
        }
        s = found
        clearTimeout(timer)
        const previous = s.clients.get(uid)
        if (previous) {
          send(previous, { fatal: '다른 탭에서 같은 계정으로 입장했습니다.' })
          previous.close(4002)
        }
        s.keys[hash(key)] = uid
        s.clients.set(uid, ws)
        live.set(id, s)
        send(ws, { welcome: { id, uid, key } })
        broadcast(id, s)
        return
      }
      if (s.clients.get(uid) !== ws) return
      if (a.type === 'signal') {
        const target = s.clients.get(a.to)
        if (target && target !== ws && s.room.people.some((p) => p.id === a.to && p.epoch === a.epoch)) {
          send(target, { from: uid, signal: a.signal, epoch: s.room.people.find((p) => p.id === uid)?.epoch })
        }
        return
      }
      if (a.type === 'end' && uid === s.room.host) {
        drop.run(id)
        live.delete(id)
        for (const c of s.clients.values()) {
          send(c, { fatal: '수업이 종료되었습니다.' })
          c.close(4003)
        }
        s.clients.clear()
        return
      }
      if (!change(s.room, uid, a)) {
        send(ws, { error: '허용되지 않은 작업이거나 판서 한도에 도달했습니다.' })
        return
      }
      // 빈번한 판서는 전체 수업을 다시 전송하지 않습니다.
      if (a.type === 'move') broadcast(id, s, false, { type: 'move', index: a.index, point: a.point }, uid)
      else if (a.type === 'draw')
        broadcast(id, s, false, { type: 'draw', points: a.points, color: a.color }, uid)
      else broadcast(id, s)
    } catch {
      send(ws, { error: '요청 처리에 실패했습니다. 다시 시도하세요.' })
    }
  })
  ws.on('close', () => {
    clearTimeout(timer)
    if (!s || s.clients.get(uid) !== ws) return
    s.clients.delete(uid)
    const p = s.room.people.find((p) => p.id === uid)
    if (p) disconnect(p)
    broadcast(id, s)
    if (!s.clients.size) live.delete(id)
  })
})
server.listen(port, '127.0.0.1', () => {
  const address = server.address()
  if (address && typeof address !== 'string') console.log(`ClassFlow http://127.0.0.1:${address.port}`)
})
