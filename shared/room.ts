export type Point = [number, number]
export const ink = ['#6845ed', '#e04364', '#087e76', '#1f2439']
export const initial: Point[] = [
  [123, 405],
  [425, 114],
  [533, 437],
  [790, 148],
]
export type Flags = { audio: boolean; video: boolean; screen: boolean }
export const off = { audio: false, video: false, screen: false }
export type Member = Flags & {
  id: string
  name: string
  online: boolean
  hand: boolean
  joined: number
  seen: number
  total: number
  epoch: string
}
export type Stroke = { author: string; color: string; points: Point[] }
export type Room = {
  title: string
  host: string
  start: number
  people: Member[]
  chat: { by: string; text: string; time: number }[]
  lines: Stroke[]
  handles: Point[]
  blank: boolean
}
export type Action =
  | { type: 'chat'; text: string }
  | { type: 'hand'; value: boolean }
  | { type: 'media'; flags: Flags }
  | { type: 'draw'; color: string; points: Point[] }
  | { type: 'move'; index: number; point: Point }
  | { type: 'undo' | 'clear' | 'reset' | 'slide' }
export type Signal = { desc?: RTCSessionDescriptionInit; ice?: RTCIceCandidateInit }
export function room(title: string, host: string, start = Date.now()): Room {
  return { title, host, start, people: [], chat: [], lines: [], handles: initial, blank: false }
}
export function connect(r: Room, id: string, name: string, epoch: string, now = Date.now()) {
  const known = r.people.find((p) => p.id === id)
  if (!known && (r.people.length >= 60 || !name.trim())) throw Error('이름 또는 누적 인원 한도를 확인하세요.')
  if (!known?.online && r.people.filter((p) => p.online && p.id !== r.host).length >= 5 && id !== r.host)
    throw Error('수강생 정원 5명이 모두 참여 중입니다.')
  if (known) {
    disconnect(known, now)
    Object.assign(known, { online: true, seen: now, epoch })
  } else
    r.people.push({
      id,
      name: name.trim().slice(0, 20),
      online: true,
      joined: now,
      seen: now,
      total: 0,
      epoch,
      hand: false,
      ...off,
    })
}
export function disconnect(p: Member, now = Date.now()) {
  if (p.online) p.total += Math.max(0, now - p.seen)
  Object.assign(p, { online: false, hand: false, ...off })
}
function valid(p: Point) {
  return (
    Array.isArray(p) &&
    p.length === 2 &&
    p.every(Number.isFinite) &&
    p[0] >= 0 &&
    p[0] <= 920 &&
    p[1] >= 0 &&
    p[1] <= 510
  )
}
// 네트워크 입력은 타입 선언과 별개로 검사하고 필요한 필드만 반영합니다.
export function change(r: Room, id: string, a: Action) {
  const p = r.people.find((x) => x.id === id && x.online)
  const host = id === r.host
  if (!p) return false
  switch (a.type) {
    case 'chat':
      if (typeof a.text !== 'string' || !a.text.trim() || a.text.length > 400) return false
      r.chat.push({ by: id, text: a.text.trim(), time: Date.now() })
      r.chat = r.chat.slice(-100)
      break
    case 'media': {
      const f = a.flags
      if (!f || [f.video, f.audio, f.screen].some((x) => typeof x !== 'boolean') || (!host && f.screen))
        return false
      p.video = f.video
      p.audio = f.audio
      p.screen = f.screen
      break
    }
    case 'hand':
      if (typeof a.value !== 'boolean') return false
      p.hand = a.value
      break
    case 'move':
      if (r.blank || !Number.isInteger(a.index) || a.index < 0 || a.index > 3 || !valid(a.point)) return false
      r.handles = r.handles.map((pt, i) => (i === a.index ? a.point : pt))
      break
    case 'draw':
      if (
        !ink.includes(a.color) ||
        !Array.isArray(a.points) ||
        !a.points.length ||
        a.points.length > 300 ||
        !a.points.every(valid) ||
        r.lines.length >= 100
      )
        return false
      r.lines.push({ author: id, color: a.color, points: a.points })
      break
    case 'undo': {
      const i = r.lines.findLastIndex((l) => l.author === id)
      if (i < 0) return false
      r.lines.splice(i, 1)
      break
    }
    case 'slide':
      if (!host) return false
      r.blank = !r.blank
      break
    case 'clear':
      if (!host) return false
      r.lines = []
      break
    case 'reset':
      if (!host) return false
      r.handles = initial
      break
    default:
      return false
  }
  return true
}
export function duration(p: Member, now: number) {
  return Math.floor((p.total + (p.online ? Math.max(0, now - p.seen) : 0)) / 1000)
}
export function csv(r: Room, now: number) {
  const rows = r.people.map((p) =>
    [
      `"${(`'${p.name}`).replaceAll('"', '""')}"`,
      new Date(p.joined).toISOString(),
      duration(p, now),
      p.online ? '참여 중' : '퇴장',
    ].join(','),
  )
  return ['이름,첫 입장(UTC),누적 참여(초),상태', ...rows].join('\r\n')
}
