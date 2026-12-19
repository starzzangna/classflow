import { type Flags, type Room, type Signal, off } from '../shared/room'
type Slot = keyof Flags
const slots: Slot[] = ['audio', 'video', 'screen']
export type Feeds = Record<string, Partial<Record<Slot, MediaStream>>>
type Peer = {
  pc: RTCPeerConnection
  epoch: string
  pending: RTCIceCandidateInit[]
  senders: RTCRtpSender[]
  send: (s: Signal) => void
}
export class MediaRoom {
  tracks: Partial<Record<Slot, MediaStreamTrack>> = {}
  peers = new Map<string, Peer>()
  feeds: Feeds = {}
  emit: (
    msg: { type: 'signal'; to: string; epoch: string; signal: Signal } | { type: 'media'; flags: Flags },
  ) => void
  update: (feeds: Feeds) => void
  notify: (error: string) => void
  iceServers: RTCIceServer[] = []
  generation = 0
  constructor(emit: MediaRoom['emit'], update: MediaRoom['update'], notify: MediaRoom['notify']) {
    this.emit = emit
    this.update = update
    this.notify = notify
  }
  attach(id: string, k: Slot, t?: MediaStreamTrack) {
    this.feeds[id] = { ...this.feeds[id], [k]: t ? new MediaStream([t]) : undefined }
    this.update({ ...this.feeds })
  }
  set(k: Slot, t?: MediaStreamTrack) {
    this.tracks[k]?.stop()
    if (t) this.tracks[k] = t
    else delete this.tracks[k]
    if (t)
      t.onended = () => {
        if (t === this.tracks[k]) this.set(k)
      }
    this.attach('self', k, t)
    for (const p of this.peers.values())
      p.senders[slots.indexOf(k)]
        ?.replaceTrack(t ?? null)
        .catch(() => this.notify('미디어 전환 실패 · 다시 켜 주세요.'))
    const flags = { ...off }
    for (const slot of slots) flags[slot] = !!this.tracks[slot]
    this.emit({ type: 'media', flags })
  }
  async toggle(k: Slot) {
    if (this.tracks[k]) {
      this.set(k)
      return
    }
    const before = this.generation
    try {
      const s =
        k === 'screen'
          ? await navigator.mediaDevices.getDisplayMedia({ video: true, audio: false })
          : await navigator.mediaDevices.getUserMedia({ [k]: true })
      if (before !== this.generation) {
        for (const t of s.getTracks()) t.stop()
        return
      }
      this.set(k, s.getTracks()[0])
    } catch {
      this.notify('장치를 열지 못했습니다. 권한과 기기를 확인한 뒤 다시 시도하세요.')
    }
  }
  clear() {
    this.generation++
    for (const t of Object.values(this.tracks)) t?.stop()
    this.tracks = {}
    for (const p of this.peers.values()) p.pc.close()
    this.peers.clear()
    this.feeds = {}
    this.update({})
  }
  sync(r: Room, me: string) {
    for (const [id, p] of this.peers) {
      if (!r.people.some((x) => x.id === id && x.online && x.epoch === p.epoch)) {
        p.pc.close()
        this.peers.delete(id)
        delete this.feeds[id]
        this.update({ ...this.feeds })
      }
    }
    for (const x of r.people) {
      const id = x.id
      if (!x.online || id === me || this.peers.has(id)) continue
      const pc = new RTCPeerConnection({ iceServers: this.iceServers })
      const send = (signal: Signal) => this.emit({ type: 'signal', to: id, epoch: x.epoch, signal })
      const p: Peer = { pc, send, epoch: x.epoch, pending: [], senders: [] }
      this.peers.set(id, p)
      pc.onicecandidate = (e) => {
        if (e.candidate && this.peers.get(id) === p) send({ ice: e.candidate.toJSON() })
      }
      pc.onconnectionstatechange = () => {
        if (pc.connectionState === 'failed')
          this.notify('영상 연결에 실패했습니다. 강의실에 다시 연결해 주세요.')
      }
      pc.ontrack = (e) => {
        if (this.peers.get(id) !== p) return
        const slot = slots[pc.getTransceivers().indexOf(e.transceiver)]
        if (slot) this.attach(id, slot, e.track)
      }
      // 항상 한 쪽만 제안합니다. 세 송신 슬롯을 미리 만들어 장치 전환 시 재협상을 피합니다.
      if (me < id) {
        p.senders = slots.map(
          (k) => pc.addTransceiver(k === 'audio' ? 'audio' : 'video', { direction: 'sendrecv' }).sender,
        )
        this.offer(p).catch(() => this.notify('영상 연결을 시작할 수 없습니다.'))
      }
    }
  }
  async bind(p: Peer) {
    await Promise.all(p.senders.map((s, i) => s.replaceTrack(this.tracks[slots[i]] ?? null)))
  }
  async offer(p: Peer) {
    await this.bind(p)
    await p.pc.setLocalDescription()
    if (p.pc.localDescription) p.send({ desc: p.pc.localDescription.toJSON() })
  }
  async signal(from: string, epoch: string, s: Signal) {
    const p = this.peers.get(from)
    if (!p || p.epoch !== epoch) return
    const { pc } = p
    try {
      if (s.desc) {
        if (!['offer', 'answer'].includes(s.desc.type)) return
        await pc.setRemoteDescription(s.desc)
        if (s.desc.type === 'offer') {
          p.senders = pc.getTransceivers().map((t) => {
            t.direction = 'sendrecv'
            return t.sender
          })
          await this.offer(p)
        }
        for (const c of p.pending.splice(0)) await pc.addIceCandidate(c)
      } else if (s.ice) {
        if (!pc.remoteDescription) {
          if (p.pending.length < 32) p.pending.push(s.ice)
        } else await pc.addIceCandidate(s.ice)
      }
    } catch {
      if (pc.signalingState !== 'closed') this.notify('영상 연결에 실패했습니다. 재연결을 시도하세요.')
    }
  }
}
