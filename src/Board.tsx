import { useRef, useState, type PointerEvent } from 'react'
import {
  MousePointer2,
  PenLine,
  Undo2,
  Trash2,
  RotateCcw,
  Presentation,
  File,
  Maximize,
  Minimize,
} from 'lucide-react'
import { ink, type Room, type Point, type Action, type Stroke } from '../shared/room'
const bound = (n: number, max: number) => Math.min(max, Math.max(0, Math.round(n)))
const clamp = ([x, y]: Point): Point => [bound(x, 920), bound(y, 510)]
const labels = ['시작점', '조절점 1', '조절점 2', '끝점']
export function Board({
  r,
  me,
  act,
  full,
  expand,
}: {
  full: boolean
  expand: (value: boolean) => void
  r: Room
  me: string
  act: (a: Action) => void
}) {
  const host = r.host === me
  const [pen, choose] = useState(false)
  const [color, tint] = useState(ink[0])

  const [draft, preview] = useState<Stroke>()
  const [drag, move] = useState<{ index: number; point: Point }>()
  const svg = useRef<SVGSVGElement>(null)
  const active = useRef<number>(-1)
  const last = useRef(0)
  const handles = r.handles.map((p, i) => (drag?.index === i ? drag.point : p))
  const [a, b, c, d] = handles
  function coords(e: PointerEvent): Point {
    const pt = new DOMPoint(e.clientX, e.clientY).matrixTransform(svg.current?.getScreenCTM()?.inverse())
    return clamp([pt.x, pt.y])
  }
  function begin(e: PointerEvent, index: number) {
    if (!e.isPrimary || e.button !== 0) return
    e.currentTarget.setPointerCapture(e.pointerId)
    active.current = e.pointerId
    if (pen) preview({ points: [coords(e)], author: me, color })
    else if (index >= 0) move({ point: coords(e), index })
  }
  function update(e: PointerEvent, done = false) {
    if (active.current !== e.pointerId) return
    const point = coords(e)
    if (drag) {
      const next = { index: drag.index, point }
      if (done || performance.now() - last.current > 55) {
        act({ type: 'move', ...next })
        last.current = performance.now()
      }
      move(done ? undefined : next)
    } else if (draft) {
      const points = [...draft.points.slice(0, 299), point]
      if (done) {
        act({ type: 'draw', color, points })
        preview(undefined)
      } else preview({ ...draft, points })
    }
    if (done) active.current = -1
  }
  const path = `M ${a} C ${b} ${c} ${d}`
  return (
    <section
      aria-label="공동 화이트보드"
      className={`board${full ? ' full' : ''}`}
      onKeyDown={(e) => {
        if (e.key === 'Escape') expand(false)
      }}
    >
      <div className="paper">
        <svg
          ref={svg}
          viewBox="0 0 920 510"
          role="img"
          aria-label={r.blank ? '자유 판서 영역' : '베지어 곡선과 네 점을 잇는 보조선'}
          style={{ touchAction: pen ? 'none' : 'auto' }}
          onPointerDown={(e) => {
            if (pen) begin(e, -1)
          }}
          onPointerMove={(e) => update(e)}
          onPointerUp={(e) => update(e, true)}
          onPointerCancel={() => {
            move(undefined)
            preview(undefined)
            active.current = -1
          }}
        >
          <title>수업 판서</title>
          {!r.blank && (
            <>
              <defs>
                <linearGradient id="curve">
                  <stop stopColor="#6745ec" />
                  <stop offset=".56" stopColor="#8a58ff" />
                  <stop offset="1" stopColor="#4b38d1" />
                </linearGradient>
              </defs>
              <g transform="translate(58,38)">
                <rect width="100" height="28" rx="8" fill="#eae4ff" />
                <text x="12" y="19" fill="#6341d7" fontSize="14" fontWeight="800" letterSpacing="1">
                  LESSON 01
                </text>
                <text x="0" y="83" fontSize="40" fontWeight="800" fill="#202239" letterSpacing="-1.5">
                  베지어 곡선의 원리
                </text>
                <text x="1" y="117" fill="#575b71" fontSize="21" fontWeight="500">
                  주황색 점을 움직여 보세요.
                </text>
              </g>
              <path
                d={`M ${a} L ${b} M ${c} L ${d}`}
                stroke="#8273bc"
                strokeWidth="2.5"
                strokeDasharray="8 7"
              />
              <path d={path} stroke="url(#curve)" strokeWidth="8" strokeLinecap="round" fill="none" />
              {handles.map(([x, y], i) => {
                const edge = i === 0 || i === 3
                return (
                  <g key={labels[i]} transform={`translate(${x} ${y})`}>
                    <circle r="21" fill={edge ? '#6442ef22' : '#ff8a452b'} />
                    <circle
                      r="11"
                      stroke={edge ? '#6845ed' : '#e56828'}
                      strokeWidth="5"
                      fill={edge ? 'white' : '#ff9050'}
                    />
                    <text
                      x={Math.max(47 - x, Math.min(873 - x, 0))}
                      textAnchor="middle"
                      y={y < 42 || (y < 455 && (i === 0 || i === 2)) ? 43 : -28}
                      fontSize="18"
                      fontWeight="700"
                      fill={edge ? '#5736ce' : '#aa421b'}
                    >
                      {labels[i]}
                    </text>
                  </g>
                )
              })}
            </>
          )}
          {[...r.lines, ...(draft ? [draft] : [])].map((l) => (
            <polyline
              key={`${l.author}-${l.points.slice(0, 4)}-${r.lines.indexOf(l)}`}
              points={l.points.join(' ')}
              stroke={l.color}
              strokeWidth="4"
              strokeLinejoin="round"
              strokeLinecap="round"
              fill="none"
            />
          ))}
        </svg>
        {!r.blank &&
          !pen &&
          handles.map(([x, y], i) => (
            <button
              type="button"
              key={labels[i]}
              aria-label={`${labels[i]} 이동`}
              title="드래그 또는 방향키로 이동"
              className="handle"
              style={{ left: `${x / 9.2}%`, top: `${y / 5.1}%` }}
              onPointerDown={(e) => begin(e, i)}
              onPointerMove={(e) => update(e)}
              onPointerUp={(e) => update(e, true)}
              onPointerCancel={() => move(undefined)}
              onKeyDown={(e) => {
                const delta = (
                  { ArrowUp: [0, -8], ArrowDown: [0, 8], ArrowLeft: [-8, 0], ArrowRight: [8, 0] } as Record<
                    string,
                    Point
                  >
                )[e.key]
                if (delta) {
                  e.preventDefault()
                  act({ type: 'move', point: clamp([x + delta[0], y + delta[1]]), index: i })
                }
              }}
            />
          ))}
      </div>
      <div className="tools">
        <button
          type="button"
          title="선택"
          aria-label="선택"
          aria-pressed={!pen}
          onClick={() => choose(false)}
        >
          <MousePointer2 />
        </button>
        <button type="button" title="펜" aria-label="펜" aria-pressed={pen} onClick={() => choose(true)}>
          <PenLine />
        </button>
        <i />
        {ink.map((v, i) => (
          <button
            type="button"
            key={v}
            aria-label={`${['보라', '빨강', '청록', '검정'][i]} 펜`}
            className="swatch"
            aria-pressed={v === color}
            onClick={() => {
              tint(v)
              choose(true)
            }}
          >
            <span style={{ background: v, color: v }} />
          </button>
        ))}
        <i />
        <button
          type="button"
          title="내 판서 실행 취소"
          aria-label="내 판서 실행 취소"
          disabled={!r.lines.some((l) => l.author === me)}
          onClick={() => act({ type: 'undo' })}
        >
          <Undo2 />
        </button>
        {host && (
          <>
            <button
              type="button"
              title="판서 모두 지우기"
              aria-label="판서 모두 지우기"
              disabled={!r.lines.length}
              onClick={() => act({ type: 'clear' })}
            >
              <Trash2 />
            </button>
            {!r.blank && (
              <button
                type="button"
                title="곡선 초기화"
                aria-label="곡선 초기화"
                onClick={() => act({ type: 'reset' })}
              >
                <RotateCcw />
              </button>
            )}
            <button
              type="button"
              title={r.blank ? '교안 보기' : '빈 보드'}
              aria-label={r.blank ? '교안 보기' : '빈 보드'}
              onClick={() => {
                act({ type: 'slide' })
                choose(!r.blank)
              }}
            >
              {r.blank ? <Presentation /> : <File />}
            </button>
          </>
        )}
        <i />
        <button
          type="button"
          title="보드 확대"
          aria-label="보드 확대"
          aria-pressed={full}
          onClick={() => expand(!full)}
        >
          {full ? <Minimize /> : <Maximize />}
        </button>
      </div>
    </section>
  )
}
