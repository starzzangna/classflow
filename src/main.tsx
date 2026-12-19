import { createRoot } from 'react-dom/client'
import { useEffect, useRef, useState, type ReactNode } from 'react'
import { Button, Dialog, Tabs, TextField } from '@forma-ui/react'
import {
  Signal,
  Plus,
  UserPlus,
  SendHorizontal,
  Hand,
  Mic,
  MicOff,
  Video,
  VideoOff,
  ScreenShare,
  PhoneOff,
  MessageSquare,
  Users,
  Download,
  RefreshCw,
  Copy,
  ChevronRight,
  Radio,
  MonitorPlay,
  PanelRightClose,
  PanelRightOpen,
} from 'lucide-react'
import '@forma-ui/react/styles.css'
import './style.css'
import { useClass } from './useClass'
import { Board } from './Board'
import { Avatar } from './Avatar'
import { csv, duration, type Room } from '../shared/room'
const clock = (ms: number) =>
  new Date(ms).toLocaleTimeString('ko-KR', { hour: '2-digit', minute: '2-digit', hour12: false })
const timer = (seconds: number) =>
  [Math.floor(seconds / 3600), Math.floor(seconds / 60) % 60, seconds % 60]
    .map((x) => String(Math.max(0, x)).padStart(2, '0'))
    .join(':')
function Player({ stream, audio = false, label }: { stream: MediaStream; audio?: boolean; label: string }) {
  const ref = useRef<HTMLVideoElement>(null)
  const [blocked, block] = useState(false)
  useEffect(() => {
    const el = ref.current
    if (!el) return
    el.srcObject = stream
    el.play().catch(() => block(true))
    return () => {
      el.srcObject = null
    }
  }, [stream])
  return (
    <>
      <video hidden={audio} muted={!audio} ref={ref} playsInline aria-label={label}>
        <track kind="captions" />
      </video>
      {blocked && audio && (
        <button
          className="unlock"
          type="button"
          onClick={() =>
            ref.current
              ?.play()
              .then(() => block(false))
              .catch(() => block(true))
          }
        >
          {audio ? '소리' : '영상'} 재생
        </button>
      )}
    </>
  )
}
function download(r: Room) {
  const a = document.createElement('a')
  a.href = URL.createObjectURL(new Blob(['\ufeff', csv(r, Date.now())], { type: 'text/csv;charset=utf-8' }))
  a.download = 'classflow-attendance.csv'
  a.click()
  setTimeout(() => URL.revokeObjectURL(a.href), 1000)
}
function App() {
  const { r, me, state, id, invite, fatal, protocol, notice, notify, act, media, feeds, start, reconnect } =
    useClass()
  const demo = state === 'demo'
  const [dialog, open] = useState<'create' | 'invite' | 'leave' | 'join' | null>(
    invite ? 'join' : location.search === '?create=1' ? 'create' : null,
  )
  const [tab, select] = useState('chat')
  const [side, show] = useState(true)
  const [resumeRoom] = useState(() => sessionStorage.getItem('classflow:last'))
  const [text, write] = useState('')
  const [busy, wait] = useState('')
  const [now, tick] = useState(Date.now)
  const [copied, copy] = useState(false)
  const [expanded, expand] = useState(false)
  const [camera, focus] = useState('')
  const [nameError, invalid] = useState('')
  const log = useRef<HTMLDivElement>(null)
  const online = r.people.filter((p) => p.online)
  const host = me === r.host
  const self = r.people.find((p) => p.id === me)
  const sharing = online.find((p) => p.screen)
  const url = `${location.origin}/?join=${id}`
  const last = r.chat.at(-1)
  useEffect(() => {
    if (last && tab === 'chat' && side) log.current?.scrollTo({ top: log.current.scrollHeight })
  }, [last, tab, side])
  useEffect(() => {
    const t = setInterval(() => tick(Date.now()), 1000)
    return () => clearInterval(t)
  }, [])
  const home = () => {
    media.clear()
    if (id && state === 'online') sessionStorage.setItem('classflow:last', id)
    location.assign('/')
  }
  const feed = (uid: string) => feeds[uid === me ? 'self' : uid]
  const large = online.find((p) => p.id === camera && p.video)
  useEffect(() => {
    if (sharing || large || (state !== 'online' && state !== 'demo')) expand(false)
  }, [sharing, large, state])
  const video = sharing ? feed(sharing.id)?.screen : large ? feed(large.id)?.video : null
  const toggle = async (k: 'audio' | 'video' | 'screen') => {
    wait(k)
    await media.toggle(k)
    wait('')
  }
  function control(label: string, icon: ReactNode, fn: () => void, on: boolean, disabled = false) {
    return (
      <button type="button" className="control" aria-pressed={on} onClick={fn} disabled={disabled}>
        {icon}
        {label}
      </button>
    )
  }
  const joining = dialog === 'join'
  const close = () => {
    open(null)
    copy(false)
    invalid('')
  }
  if (!demo && state !== 'online')
    return (
      <main className="status">
        <img width="52" alt="" src="/flow.svg" />
        <h1 role="status">
          {state === 'fatal'
            ? fatal
            : state === 'retry'
              ? '연결이 끊겨 다시 입장하고 있습니다.'
              : '강의실 연결 중…'}
        </h1>
        {state === 'retry' && (
          <>
            <p>연결이 복구되면 장치를 다시 켜 주세요.</p>
            <Button onClick={reconnect}>지금 다시 연결</Button>
          </>
        )}
        <Button variant="outline" onClick={home}>
          처음으로
        </Button>
      </main>
    )
  return (
    <div className="app">
      <header inert={expanded}>
        <strong className="logo">
          <img src="/flow.svg" alt="" />
          ClassFlow
        </strong>
        <span className="divider" />
        <h1>{r.title}</h1>
        <span className={`badge ${demo ? 'purple' : ''}`}>
          <span />
          {demo ? '체험 모드' : protocol}
        </span>
        <div className="spacer" />
        <span className="time">
          <Signal aria-label={demo ? '체험용 표시' : '수업 서버 연결됨'} />
          {timer(Math.floor((now - r.start) / 1000))}
        </span>
        {demo && resumeRoom && /^[-0-9a-f]{36}$/.test(resumeRoom) && (
          <button type="button" className="resume" onClick={() => location.assign(`/?room=${resumeRoom}`)}>
            수업 복귀
          </button>
        )}
        <Button onClick={() => open(demo ? 'create' : 'invite')}>
          {demo ? <Plus /> : <UserPlus />}
          {demo ? '새 수업 만들기' : '초대하기'}
        </Button>
      </header>
      <main className={side ? '' : 'wide'}>
        <div className="stage">
          {sharing || large ? (
            <section className="present">
              {video ? (
                <Player stream={video} label={sharing ? '공유 화면' : '확대 영상'} />
              ) : (
                <p role="status">영상 연결 중…</p>
              )}
              {!sharing && <Button onClick={() => focus('')}>보드로 돌아가기</Button>}
            </section>
          ) : (
            <Board full={expanded} expand={expand} r={r} me={me} act={act} />
          )}
          {/* biome-ignore lint/a11y/noNoninteractiveTabindex: 좁은 화면에서 방향키로 참가자 목록을 스크롤합니다. */}
          <section inert={expanded} aria-label="참여자 영상 목록" className="strip" tabIndex={0}>
            {online.map((p) => {
              const stream = feed(p.id)
              const idx = r.people.indexOf(p)
              return (
                <div className={`tile${p.id === r.host ? ' teacher' : ''}`} key={p.id}>
                  {p.video && stream?.video ? (
                    <button
                      type="button"
                      className="cam"
                      aria-label={`${p.name} 영상 확대 전환`}
                      onClick={() => focus(camera === p.id ? '' : p.id)}
                    >
                      <Player stream={stream.video} label={`${p.name} 영상`} />
                    </button>
                  ) : (
                    <Avatar i={idx} />
                  )}
                  {p.id !== me && p.audio && stream?.audio && (
                    <Player stream={stream.audio} label={`${p.name} 음성`} audio />
                  )}
                  <span className="who">
                    {p.id === r.host && <b>강사</b>}
                    {p.name}
                    {p.id === me ? ' (나)' : ''}
                  </span>
                  <span className="indicators">
                    {p.hand && <Hand aria-label="손듦" className="raised" />}
                    {p.audio ? <Mic aria-label="마이크 켜짐" /> : <MicOff aria-label="음소거" />}
                  </span>
                </div>
              )
            })}
            {online.length === 1 && (
              <button type="button" className="add" onClick={() => open('invite')}>
                <UserPlus />
                참여자 초대
              </button>
            )}
          </section>
        </div>
        {side && (
          <aside inert={expanded} aria-label="수업 활동">
            <Tabs
              label="강의실"
              value={tab}
              onValueChange={select}
              items={[
                {
                  value: 'chat',
                  label: '채팅',
                  panel: (
                    <div className="chat">
                      {/* biome-ignore lint/a11y/noNoninteractiveTabindex: 이전 메시지를 키보드로 탐색합니다. */}
                      <div tabIndex={0} role="log" aria-label="대화 내용" className="messages" ref={log}>
                        {!r.chat.length && (
                          <div className="empty">
                            <MessageSquare />
                            <strong>첫 대화를 시작하세요</strong>
                            <span>수업에 참여한 모두에게 보입니다.</span>
                          </div>
                        )}
                        {r.chat.map((m, i) => {
                          const p = r.people.find((p) => p.id === m.by)
                          if (!p) return null
                          return (
                            <article key={`${m.time}-${i}`}>
                              <Avatar i={r.people.indexOf(p)} />
                              <div>
                                <div className="author">
                                  <strong>{p.name}</strong>
                                  {p.id === r.host && <b>강사</b>}
                                  <time>{clock(m.time)}</time>
                                </div>
                                <p>{m.text}</p>
                              </div>
                            </article>
                          )
                        })}
                      </div>
                      <form
                        className="compose"
                        onSubmit={(e) => {
                          e.preventDefault()
                          if (text.trim()) {
                            act({ type: 'chat', text })
                            write('')
                          }
                        }}
                      >
                        <input
                          aria-label="메시지"
                          placeholder="메시지를 입력하세요"
                          value={text}
                          maxLength={import.meta.env.VITE_HOSTED ? 120 : 400}
                          onChange={(e) => write(e.target.value)}
                        />
                        <button type="submit" aria-label="전송" disabled={!text.trim()}>
                          <SendHorizontal />
                        </button>
                      </form>
                    </div>
                  ),
                },
                {
                  value: 'people',
                  label: `참여자 ${online.length}`,
                  panel: (
                    <div className="people">
                      <h2>
                        <Users />
                        출석 현황
                      </h2>
                      {r.people.map((p, i) => (
                        <article key={p.id}>
                          <Avatar i={i} />
                          <div>
                            <strong>
                              {p.name}
                              {p.id === me ? ' (나)' : ''}
                            </strong>{' '}
                            {p.id === r.host && <b>강사</b>}
                            <small>
                              {p.online ? '참여 중' : '퇴장'} · {timer(duration(p, now))}
                            </small>
                          </div>
                          {p.hand && <Hand aria-label="손듦" className="raised" />}
                        </article>
                      ))}
                      {host && (
                        <Button variant="outline" onClick={() => download(r)}>
                          <Download />
                          출석부 CSV 저장
                        </Button>
                      )}
                    </div>
                  ),
                },
              ]}
            />
          </aside>
        )}
      </main>
      <footer inert={expanded}>
        <div className="info">
          {demo ? (
            <>
              <Radio />
              체험 강의실
            </>
          ) : (
            <button type="button" onClick={reconnect}>
              <RefreshCw />
              다시 연결
            </button>
          )}
        </div>
        <div className="controls">
          {control(
            '마이크',
            self?.audio ? <Mic /> : <MicOff />,
            () => toggle('audio'),
            !!self?.audio,
            !!busy,
          )}
          {control(
            '카메라',
            self?.video ? <Video /> : <VideoOff />,
            () => toggle('video'),
            !!self?.video,
            !!busy,
          )}
          {host && control('화면 공유', <ScreenShare />, () => toggle('screen'), !!self?.screen, !!busy)}
          {control('손들기', <Hand />, () => act({ type: 'hand', value: !self?.hand }), !!self?.hand)}
          {control(
            '채팅',
            <MessageSquare />,
            () => {
              if (tab === 'chat') show(!side)
              else {
                select('chat')
                show(true)
              }
            },
            side && tab === 'chat',
          )}
          {control(
            '참여자',
            <Users />,
            () => {
              if (tab === 'people') show(!side)
              else {
                select('people')
                show(true)
              }
            },
            side && tab === 'people',
          )}
        </div>
        <div className="end">
          <button
            type="button"
            className="collapse"
            aria-label={side ? '패널 접기' : '패널 펼치기'}
            onClick={() => show(!side)}
          >
            {side ? <PanelRightClose /> : <PanelRightOpen />}
          </button>
          <button className="leave" type="button" onClick={() => open('leave')}>
            <PhoneOff />
            {demo ? '체험 종료' : '나가기'}
          </button>
        </div>
      </footer>
      {notice && (
        <div role="alert" className="notice">
          {notice}
        </div>
      )}
      <Dialog
        title={
          joining
            ? '수업 참여'
            : dialog === 'create'
              ? '새 수업 만들기'
              : dialog === 'invite'
                ? '참여자 초대'
                : demo
                  ? '체험을 종료할까요?'
                  : '강의실 나가기'
        }
        open={!!dialog}
        onOpenChange={close}
      >
        {(joining || dialog === 'create') && (
          <form
            className="fields"
            onSubmit={(e) => {
              e.preventDefault()
              const form = new FormData(e.currentTarget)
              const name = String(form.get('name')).trim()
              if (!name) {
                invalid('이름을 입력하세요.')
                return
              }
              close()
              write('')
              focus('')
              select('chat')
              show(true)
              start({ name, id: joining ? invite : null, title: String(form.get('title') || '') })
            }}
          >
            {!joining && (
              <TextField
                label="수업 이름"
                name="title"
                required
                pattern=".*\S.*"
                maxLength={50}
                defaultValue="인터랙션 디자인 기초"
              />
            )}
            <TextField
              label="표시 이름"
              name="name"
              required
              placeholder="별명을 입력하세요"
              error={nameError}
              maxLength={20}
            />
            <p>
              카메라와 마이크는 꺼진 상태로 입장합니다. 신뢰하는 사람과만 링크를 공유하세요. 별명, 출석, 채팅,
              판서는 서버에 저장되며 강사가 수업을 종료하면 삭제됩니다.{' '}
              {import.meta.env.VITE_HOSTED &&
                '공개 데모는 1시간 후 만료됩니다. 연결 신호는 중계를 위해 일시 저장됩니다.'}
            </p>
            <Button type="submit">
              {joining ? '수강생으로 입장' : '강사로 입장'}
              <ChevronRight />
            </Button>
          </form>
        )}
        {dialog === 'invite' && (
          <div className="fields">
            {notice && <p role="alert">{notice}</p>}
            <p>
              {!import.meta.env.VITE_HOSTED && '로컬에서는 같은 컴퓨터에서만 참여할 수 있습니다. '} 링크를
              가진 사람은 누구나 수강생으로 입장할 수 있습니다. 최대 5명까지 참여 가능합니다.
            </p>
            <TextField label="초대 링크" readOnly value={url} onFocus={(e) => e.target.select()} />
            <Button
              onClick={async () => {
                try {
                  await navigator.clipboard.writeText(url)
                  copy(true)
                } catch {
                  notify('주소를 선택해 직접 복사하세요.')
                }
              }}
            >
              <Copy />
              {copied ? '복사 완료' : '링크 복사'}
            </Button>
            <a target="_blank" rel="noopener noreferrer" href={url}>
              <MonitorPlay />
              수강생 화면 열기
            </a>
          </div>
        )}
        {dialog === 'leave' && (
          <div className="fields">
            <p>
              {demo
                ? '체험 기록은 초기화됩니다. 새 수업에서 실제 참여자를 초대할 수 있습니다.'
                : host
                  ? '수업을 종료하면 모두 퇴장하고 수업 기록이 삭제됩니다. 필요한 출석부를 먼저 저장하세요.'
                  : '같은 탭에서 수업 복귀를 선택해 다시 참여할 수 있습니다.'}
            </p>
            {demo ? (
              <Button
                onClick={() => {
                  media.clear()
                  location.assign('/?create=1')
                }}
              >
                새 수업 만들기
              </Button>
            ) : (
              host && (
                <>
                  <Button variant="outline" onClick={() => download(r)}>
                    출석부 CSV 저장
                  </Button>
                  <Button variant="danger" onClick={() => act({ type: 'end' })}>
                    모두의 수업 종료
                  </Button>
                </>
              )
            )}
            {!demo && (
              <Button
                variant="outline"
                onClick={() => {
                  close()
                  reconnect()
                }}
              >
                장치 끄고 다시 연결
              </Button>
            )}
            <Button variant="outline" onClick={home}>
              {demo ? '체험 초기화' : '나만 나가기'}
            </Button>
          </div>
        )}
      </Dialog>
    </div>
  )
}
const root = document.getElementById('root')
if (root) createRoot(root).render(<App />)
