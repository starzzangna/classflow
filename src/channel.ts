// 브라우저마다 다른 Worker에 연결될 수 있어 버전과 수신 순번을 함께 전달합니다.
export class HostedChannel {
  readyState: number = WebSocket.CONNECTING
  onmessage?: (event: { data: string }) => void
  onopen?: () => void
  onclose?: () => void
  ws?: WebSocket
  frame: Record<string, unknown> = {}
  pending: unknown[] = []
  timer = 0
  deadline = 0
  active = false
  last = 0
  mode = 'HTTPS'
  constructor(httpsOnly: boolean) {
    if (httpsOnly) {
      queueMicrotask(() => this.open())
      return
    }
    const ws = new WebSocket(`wss://${location.host}/socket`)
    this.ws = ws
    this.deadline = window.setTimeout(() => this.close(), 5000)
    ws.onopen = () => {
      this.mode = 'WSS'
      this.open()
    }
    ws.onmessage = (e) => this.receive(JSON.parse(e.data))
    ws.onclose = () => this.close()
    ws.onerror = () => this.close()
  }
  open() {
    if (this.readyState !== WebSocket.CONNECTING) return
    clearTimeout(this.deadline)
    this.readyState = WebSocket.OPEN
    this.onopen?.()
  }
  send(raw: string) {
    const event = JSON.parse(raw)
    if (event.type === 'enter') this.frame = event
    else {
      const last = this.pending.at(-1) as { type: string; index: number } | undefined
      if (event.type === 'move' && last?.type === 'move' && event.index === last.index) this.pending.pop()
      this.pending.push(event)
    }
    if (!this.active) void this.flush()
  }
  async flush() {
    if (this.readyState !== WebSocket.OPEN || this.active) return
    clearTimeout(this.timer)
    this.active = true
    this.last = Math.min(this.pending.length, 40)
    const body = JSON.stringify({ ...this.frame, events: this.pending.slice(0, this.last) })
    this.deadline = window.setTimeout(() => this.close(), 8000)
    try {
      if (this.ws) this.ws.send(body)
      else {
        const response = await fetch('/exchange', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body,
          signal: AbortSignal.timeout(7500),
        })
        if (!response.ok) throw Error()
        this.receive(await response.json())
      }
    } catch {
      this.close()
    }
  }
  receive(m: {
    welcome?: { id: string; key: string; epoch: string }
    busy?: boolean
    redial?: boolean
    cursor: number
    version: number
    signals?: unknown[]
    room?: unknown
    error?: string
    fatal?: string
  }) {
    if (this.readyState !== WebSocket.OPEN) return
    clearTimeout(this.deadline)
    if (m.redial) {
      this.close()
      return
    }
    const dispatch = (v: unknown) => this.onmessage?.({ data: JSON.stringify(v) })
    if (!m.busy) {
      this.pending.splice(0, this.last)
      if (m.welcome) {
        const { id, key, epoch } = m.welcome
        Object.assign(this.frame, { id, key, epoch })
        dispatch({ welcome: m.welcome, protocol: this.mode })
      }
      if (m.fatal) {
        dispatch({ fatal: m.fatal })
        this.close()
        return
      }
      if (m.version !== undefined) Object.assign(this.frame, { version: m.version, cursor: m.cursor })
      if (m.room) dispatch({ room: m.room })
      for (const message of m.signals || []) dispatch(message)
      if (m.error) dispatch({ error: m.error })
    }
    this.active = false
    this.timer = window.setTimeout(() => this.flush(), m.busy ? 150 : this.pending.length ? 0 : 550)
  }
  close() {
    if (this.readyState === WebSocket.CLOSED) return
    this.readyState = WebSocket.CLOSED
    clearTimeout(this.timer)
    clearTimeout(this.deadline)
    if (this.frame.epoch) {
      void fetch('/exchange', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...this.frame, events: [{ type: 'exit' }] }),
        keepalive: true,
      }).catch(() => {})
    }
    this.ws?.close()
    this.onclose?.()
  }
}
