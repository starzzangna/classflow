import { room, change, connect, disconnect, type Room, type Action, type Signal } from '../shared/room.ts'
type DB = {
  prepare: (sql: string) => {
    bind: (...args: (string | number)[]) => {
      run: () => Promise<{ meta: { changes: number } }>
      first: () => Promise<{ revision: number; payload: string } | null>
    }
  }
}
export type Env = { DB: DB; TURN_KEY_ID?: string; TURN_KEY_API_TOKEN?: string }
type Frame = {
  id: string | null
  name: string
  title?: string
  key?: string
  epoch?: string
  version?: number
  cursor?: number
  events?: Array<
    Action | { type: 'end' | 'exit' } | { type: 'signal'; to: string; epoch: string; signal: Signal }
  >
}
type Entry = {
  room: Room
  keys: Record<string, string>
  pulse: Record<string, number>
  version: number
  seq: number
  mail: { from: string; epoch: string; to: string; signal: Signal; seq: number; ts: number }[]
}
const bytes = (v: string) => new TextEncoder().encode(v)
async function digest(key: string) {
  const hash = await crypto.subtle.digest('SHA-256', bytes(key))
  return Array.from(new Uint8Array(hash), (v) => v.toString(16).padStart(2, '0')).join('')
}
export async function ice(env: Env): Promise<RTCIceServer[]> {
  const fallback = [{ urls: 'stun:stun.cloudflare.com:3478' }]
  if (!env.TURN_KEY_ID || !env.TURN_KEY_API_TOKEN) return fallback
  try {
    const response = await fetch(
      `https://rtc.live.cloudflare.com/v1/turn/keys/${encodeURIComponent(env.TURN_KEY_ID)}/credentials/generate-ice-servers`,
      {
        method: 'POST',
        headers: { Authorization: `Bearer ${env.TURN_KEY_API_TOKEN}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({ ttl: 3900 }),
        signal: AbortSignal.timeout(3500),
      },
    )
    if (response.ok) {
      const data = (await response.json()) as { iceServers: RTCIceServer[] }
      if (Array.isArray(data.iceServers) && data.iceServers.length) return data.iceServers
    }
  } catch {
    /* 중계 서버 발급이 지연돼도 직접 연결은 시도합니다. */
  }
  return fallback
}
const expired = { fatal: '수업이 종료되었습니다.' }
const invalid = { fatal: '입장 정보가 올바르지 않습니다.' }
const superseded = { fatal: '이전 연결이 만료됐습니다. 같은 탭에서 다시 입장하세요.' }
type Reply = {
  fatal?: string
  error?: string
  busy?: boolean
  redial?: boolean
  welcome?: { id: string; uid: string; key: string; epoch: string; iceServers: RTCIceServer[] }
  room?: Room
  version?: number
  cursor?: number
  signals?: { from: string; epoch: string; signal: Signal }[]
}
export async function exchange(env: Env, a: Frame): Promise<Reply> {
  const create = a.id === null
  const entering = !a.epoch
  if (
    !a.name ||
    typeof a.name !== 'string' ||
    !a.name.trim() ||
    a.name.length > 20 ||
    (!entering && !a.key) ||
    (a.key && typeof a.key !== 'string') ||
    (create && (a.key || !entering))
  )
    return invalid
  const id = create ? crypto.randomUUID() : a.id
  if (typeof id !== 'string' || !/^[-a-f0-9]{36}$/.test(id)) return invalid
  const key = a.key || crypto.randomUUID()
  const hash = await digest(key)
  const db = env.DB
  if (create) await db.prepare('DELETE FROM classes WHERE expires < ?').bind(Date.now()).run()
  // 같은 버전을 읽은 두 세션이 충돌하면 최신 상태에 명령을 다시 적용합니다.
  for (let retry = 0; retry < 7; retry++) {
    const now = Date.now()
    const row = create
      ? null
      : await db
          .prepare('SELECT revision,payload FROM classes WHERE id=? AND expires>?')
          .bind(id, now)
          .first()
    if (!row && !create) return expired
    let uid: string = crypto.randomUUID()
    const s: Entry = row
      ? JSON.parse(row.payload)
      : {
          room: room(
            String(a.title || '새 수업')
              .trim()
              .slice(0, 50),
            uid,
          ),
          keys: {},
          pulse: {},
          version: 0,
          seq: 0,
          mail: [],
        }
    if (a.key) {
      if (!Object.hasOwn(s.keys, hash)) return invalid
      uid = s.keys[hash]
    }
    const r = s.room
    let dirty = false,
      changed = false
    for (const p of r.people) {
      if (p.online && p.id !== uid && now - s.pulse[p.id] > 26000) {
        disconnect(p, s.pulse[p.id])
        changed = true
      }
    }
    if (entering) {
      try {
        connect(r, uid, a.name, crypto.randomUUID(), now)
      } catch (e) {
        return { fatal: (e as Error).message }
      }
      s.keys[hash] = uid
      changed = true
    }
    const self = r.people.find((p) => p.id === uid)
    if (!self || (!entering && self.epoch !== a.epoch)) return superseded
    if (!self.online) return { redial: true }
    if (entering || now - s.pulse[uid] > 7000) {
      s.pulse[uid] = now
      dirty = true
    }
    const old = s.mail.length
    s.mail = s.mail.filter((m) => m.ts > now - 20000 && !(m.to === self.epoch && m.seq <= (a.cursor || 0)))
    if (old !== s.mail.length) dirty = true
    let error = ''
    if (!entering && Array.isArray(a.events)) {
      for (const action of a.events.slice(0, 40)) {
        if (!self.online) break
        if (action.type === 'end' && r.host === uid) {
          await db.prepare('DELETE FROM classes WHERE id=?').bind(id).run()
          return expired
        }
        if (action.type === 'exit') {
          disconnect(self, now)
          changed = true
          break
        }
        if (action.type === 'draw' && JSON.stringify(r.lines).length > 27000) {
          error = '데모 판서 한도입니다. 지운 후 다시 시도하세요.'
          continue
        }
        if (action.type === 'signal') {
          const dest = r.people.find((p) => p.online && p.id === action.to && p.epoch === action.epoch)
          if (
            dest &&
            dest !== self &&
            JSON.stringify(action.signal || {}).length < 15000 &&
            action.signal &&
            (action.signal.ice || action.signal.desc)
          ) {
            s.mail.push({
              from: uid,
              epoch: self.epoch,
              to: dest.epoch,
              signal: action.signal,
              seq: ++s.seq,
              ts: now,
            })
            dirty = true
          }
        } else if (action.type === 'chat' && action.text?.length > 120)
          error = '데모 채팅은 최대 120자입니다.'
        else if (change(r, uid, action as Action)) changed = true
        else error = '요청을 적용할 수 없습니다. 권한과 판서 한도를 확인하세요.'
      }
    }
    if (changed) s.version++
    if (dirty || changed) {
      const payload = JSON.stringify(s)
      if (bytes(payload).length > 97000) return { fatal: '수업 기록의 저장 한도를 초과했습니다.' }
      const write = row
        ? db
            .prepare('UPDATE classes SET payload=?,revision=revision+1 WHERE id=? AND revision=?')
            .bind(payload, id, row.revision)
        : db
            .prepare('INSERT INTO classes(id,revision,expires,payload) VALUES(?,1,?,?)')
            .bind(id, now + 3600000, payload)
      if (!(await write.run()).meta.changes) continue
    }
    const signals = s.mail
      .filter((m) => m.to === self.epoch && m.seq > (a.cursor || 0))
      .map(({ from, epoch, signal }) => ({ from, epoch, signal }))
    return {
      welcome: entering ? { id, uid, key, epoch: self.epoch, iceServers: await ice(env) } : undefined,
      room: entering || a.version !== s.version ? r : undefined,
      version: s.version,
      cursor: s.seq,
      signals,
      error,
    }
  }
  return { busy: true }
}
