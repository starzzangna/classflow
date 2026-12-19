import { useEffect, useRef, useState } from 'react'
import { change, type Action, type Room } from '../shared/room'
import { HostedChannel } from './channel'
import { sample } from './demo'
import { MediaRoom, type Feeds } from './media'
type Entry = { id: string | null; name: string; title?: string; key?: string }
const url = new URL(location.href)
const invite = url.searchParams.get('join')
function resume(): Entry | null {
  const id = url.searchParams.get('room')
  if (!id || invite) return null
  if (!/^[-0-9a-f]{36}$/.test(id)) return null
  const entry = sessionStorage.getItem(`classflow:${id}`)
  return entry ? JSON.parse(entry) : null
}
export function useClass() {
  const [r, set] = useState(sample)
  const [me, identify] = useState('0')
  const [entry, enter] = useState<Entry | null>(resume)
  const [state, status] = useState<'demo' | 'connecting' | 'online' | 'retry' | 'fatal'>(
    entry ? 'connecting' : 'demo',
  )
  const [notice, notify] = useState('')
  const [fatal, fail] = useState('')
  const [attempt, retry] = useState(0)
  const [feeds, update] = useState<Feeds>({})
  const [id, setId] = useState(entry?.id)
  const socket = useRef<WebSocket | HostedChannel | null>(null)
  const [protocol, transport] = useState('WS')
  const httpsOnly = useRef(false)
  const demo = useRef(r)
  const send = useRef<(a: Action) => void>(() => {})
  const [media] = useState(
    () =>
      new MediaRoom(
        (a) => {
          if (a.type === 'signal') {
            if (socket.current?.readyState === WebSocket.OPEN) socket.current.send(JSON.stringify(a))
          } else send.current(a)
        },
        update,
        notify,
      ),
  )
  function act(a: Action | { type: 'end' }) {
    if (state === 'demo') {
      if (a.type !== 'end' && change(demo.current, '0', a)) set({ ...demo.current })
      else notify('판서 한도를 확인하세요.')
    } else if (socket.current?.readyState === WebSocket.OPEN && state === 'online')
      socket.current.send(JSON.stringify(a))
    else notify('다시 연결한 후 시도하세요.')
  }
  send.current = act
  useEffect(() => {
    if (!entry) return () => media.clear()
    let active = true,
      timeout: number | undefined,
      count = 0
    let credentials = entry,
      uid = ''
    let current: Room
    function dial() {
      if (!active) return
      const ws = import.meta.env.VITE_HOSTED
        ? new HostedChannel(httpsOnly.current)
        : new WebSocket(`${(location.protocol === 'https:' ? 'wss://' : 'ws://') + location.host}/socket`)
      socket.current = ws
      const limit = window.setTimeout(() => ws.close(), 10000)
      ws.onopen = () => ws.send(JSON.stringify({ type: 'enter', ...credentials }))
      let welcomed = false
      ws.onmessage = (e: { data: string }) => {
        if (!active || socket.current !== ws) return
        const msg = JSON.parse(e.data)
        if (msg.welcome) {
          clearTimeout(limit)
          welcomed = true
          transport(msg.protocol || 'WS')
          media.iceServers = msg.welcome.iceServers || []
          const { id, key } = msg.welcome
          sessionStorage.removeItem('classflow:last')
          uid = msg.welcome.uid
          identify(uid)
          setId(id)
          credentials = { id, key, name: entry?.name || '참가자' }
          sessionStorage.setItem(`classflow:${id}`, JSON.stringify(credentials))
          history.replaceState(null, '', `/?room=${id}`)
        } else if (msg.room) {
          current = msg.room
          set(current)
          status('online')
          count = 0
          media.sync(current, uid)
        } else if (msg.action) {
          const next = { ...current, lines: [...current.lines] }
          if (change(next, msg.by, msg.action)) {
            current = next
            set(next)
          }
        } else if (msg.signal) void media.signal(msg.from, msg.epoch, msg.signal)
        else if (msg.fatal) {
          active = false
          media.clear()
          if (credentials.id === sessionStorage.getItem('classflow:last'))
            sessionStorage.removeItem('classflow:last')
          fail(msg.fatal)
          status('fatal')
          if (credentials.id && !msg.fatal.includes('이전 연결'))
            sessionStorage.removeItem(`classflow:${credentials.id}`)
        } else if (msg.error) notify(msg.error)
      }
      ws.onclose = () => {
        clearTimeout(limit)
        if (!active) return
        media.clear()
        if (!welcomed && ws instanceof HostedChannel) httpsOnly.current = true
        status('retry')
        timeout = window.setTimeout(dial, Math.min(8000, 800 * 2 ** count++))
      }
    }
    dial()
    return () => {
      active = false
      clearTimeout(timeout)
      socket.current?.close()
      media.clear()
    }
  }, [entry, media, attempt])
  useEffect(() => {
    if (!notice) return
    const t = setTimeout(() => notify(''), 5500)
    return () => clearTimeout(t)
  }, [notice])
  useEffect(() => {
    const stop = () => {
      media.clear()
      socket.current?.close()
    }
    window.addEventListener('pagehide', stop)
    return () => window.removeEventListener('pagehide', stop)
  }, [media])
  return {
    r,
    me,
    state,
    id,
    invite: invite ?? (!entry ? url.searchParams.get('room') : null),
    fatal,
    protocol,
    notice,
    notify,
    act,
    media,
    feeds,
    start: (e: Entry) => {
      status('connecting')
      enter(e)
    },
    reconnect: () => {
      if (id) {
        status('connecting')
        enter(JSON.parse(sessionStorage.getItem(`classflow:${id}`) || 'null'))
      }
      retry((i) => i + 1)
    },
  }
}
