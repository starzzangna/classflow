import { exchange, type Env } from './cloud.ts'
declare const __FILES__: Record<string, string>
declare const WebSocketPair: new () => [WebSocket, WebSocket & { accept: () => void }]
const files = __FILES__
const headers = {
  'Cache-Control': 'no-store',
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'X-Frame-Options': 'DENY',
}
async function reply(env: Env, text: string) {
  if (text.length > 64000) return { fatal: '입력 크기를 줄여 주세요.' }
  try {
    return await exchange(env, JSON.parse(text))
  } catch {
    return { redial: true }
  }
}
export default {
  async fetch(req: Request, env: Env) {
    const url = new URL(req.url)
    if (url.pathname === '/socket' || url.pathname === '/exchange') {
      if (req.headers.get('Origin') !== url.origin) return new Response(null, { status: 403 })
      if (url.pathname === '/socket' && req.headers.get('Upgrade')?.toLowerCase() === 'websocket') {
        const [client, server] = new WebSocketPair()
        server.accept()
        let active = false
        server.addEventListener('message', async (e) => {
          if (active || typeof e.data !== 'string') {
            server.close(1008, 'busy')
            return
          }
          active = true
          const result = await reply(env, e.data)
          active = false
          if (server.readyState === 1) server.send(JSON.stringify(result))
        })
        server.addEventListener('close', () => {
          if (server.readyState < 2) server.close()
        })
        return new Response(null, { status: 101, webSocket: client } as ResponseInit)
      }
      if (
        req.method !== 'POST' ||
        !req.headers.get('Content-Type')?.startsWith('application/json') ||
        Number(req.headers.get('Content-Length')) > 64000
      )
        return new Response(null, { status: 400 })
      return Response.json(await reply(env, await req.text()), { headers })
    }
    const path = url.pathname === '/' ? '/index.html' : url.pathname
    if (!Object.hasOwn(files, path)) return new Response(null, { status: 404 })
    const font = path.endsWith('woff2')
    const mime = font
      ? 'font/woff2'
      : path.endsWith('.js')
        ? 'text/javascript'
        : path.endsWith('css')
          ? 'text/css'
          : path.endsWith('svg')
            ? 'image/svg+xml'
            : 'text/html;charset=utf-8'
    return new Response(font ? Uint8Array.from(atob(files[path]), (c) => c.charCodeAt(0)) : files[path], {
      headers: {
        ...headers,
        'Content-Type': mime,
        'Cache-Control': path.startsWith('/assets/') ? 'public,max-age=31536000,immutable' : 'no-cache',
      },
    })
  },
}
