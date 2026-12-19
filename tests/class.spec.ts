import { test, expect, type Page, type Browser } from '@playwright/test'
import AxeBuilder from '@axe-core/playwright'
import { readFile } from 'node:fs/promises'
const btn = (p: Page, name: string) => p.getByRole('button', { name, exact: true })
async function pair(host: Page, browser: Browser) {
  await host.goto('/')
  await btn(host, '새 수업 만들기').click()
  await host.getByLabel('표시 이름').fill('진행자')
  await btn(host, '강사로 입장').click()
  await btn(host, '초대하기').click({ timeout: 18000 })
  const link = await host.getByLabel('초대 링크').inputValue()
  expect([...new URL(link).searchParams.keys()]).toEqual(['join'])
  await host.keyboard.press('Escape')
  const student = await browser.newPage({ viewport: { width: 390, height: 844 } })
  await student.goto(link)
  await student.getByLabel('표시 이름').fill('학생')
  await btn(student, '수강생으로 입장').click()
  await expect(host.getByRole('tab', { name: '참여자 2' })).toBeVisible()
  await expect(student.getByRole('tab', { name: '참여자 2' })).toBeVisible()
  await expect(btn(student, '화면 공유')).toHaveCount(0)
  if (process.env.DEMO_URL)
    console.log(
      '접속 방식',
      await host.locator('.badge').innerText(),
      await student.locator('.badge').innerText(),
    )
  return student
}
test('두 세션에서 채팅, 손들기, 판서, 출석 내보내기, 전체 종료', async ({ page, browser }) => {
  const s = await pair(page, browser)
  await s.getByLabel('메시지').fill('질문입니다')
  await s.getByLabel('메시지').press('Enter')
  await expect(page.getByText('질문입니다')).toBeVisible()
  await btn(s, '손들기').click()
  await expect(page.locator('.tile .raised')).toHaveCount(1)
  const point = btn(page, '조절점 1 이동')
  const old = await point.getAttribute('style')
  await btn(s, '조절점 1 이동').press('ArrowDown')
  await expect(point).not.toHaveAttribute('style', String(old))
  await btn(page, '펜').click()
  const box = await page.locator('.paper').boundingBox()
  if (!box) throw Error()
  await page.mouse.move(box.x + 80, box.y + 80)
  await page.mouse.down()
  await page.mouse.move(box.x + 200, box.y + 200, { steps: 12 })
  await page.mouse.up()
  await expect(s.locator('polyline')).toHaveCount(1)
  await s.reload()
  await expect(s.getByText('질문입니다')).toBeVisible()
  await expect(s.locator('polyline')).toHaveCount(1)
  await btn(page, '내 판서 실행 취소').click()
  await expect(s.locator('polyline')).toHaveCount(0)
  await page.getByRole('tab', { name: '참여자 2' }).click()
  const result = page.waitForEvent('download')
  await btn(page, '출석부 CSV 저장').click()
  const csv = await readFile(await (await result).path(), 'utf8')
  expect(csv.match(/학생/g)).toHaveLength(1)
  await btn(page, '나가기').click()
  await btn(page, '모두의 수업 종료').press('Enter')
  await expect(s.getByText('수업이 종료되었습니다.')).toBeVisible()
  await s.close()
})
test('가상 장치로 브라우저 간 WebRTC 프레임과 음성 수신, 공유 후 복귀', async ({ page, browser }) => {
  await page.addInitScript(() => {
    const peers: RTCPeerConnection[] = []
    const rtc = window.RTCPeerConnection
    window.RTCPeerConnection = class extends rtc {
      constructor(config?: RTCConfiguration) {
        super(config)
        peers.push(this)
      }
    }
    Object.assign(window, {
      received: async () => {
        let audio = 0,
          video = 0
        for (const pc of peers) {
          const stats = await pc.getStats()
          stats.forEach((stat) => {
            if (stat.type === 'inbound-rtp' && stat.kind === 'audio') audio += stat.packetsReceived
            if (stat.type === 'inbound-rtp' && stat.kind === 'video') video += stat.framesDecoded
          })
        }
        return { audio, video }
      },
    })
  })
  const s = await pair(page, browser)
  await btn(page, '카메라').click()
  await expect
    .poll(() => s.locator('.cam video').evaluateAll((els) => (els[0] as HTMLVideoElement)?.videoWidth || 0))
    .toBeGreaterThan(0)
  await btn(s, '마이크').click()
  await expect
    .poll(() =>
      page.locator('video[hidden]').evaluateAll((els) => (els[0] as HTMLVideoElement)?.currentTime || 0),
    )
    .toBeGreaterThan(0)
  await btn(s, '카메라').click()
  const received = () =>
    page.evaluate(() =>
      (window as unknown as { received: () => Promise<{ audio: number; video: number }> }).received(),
    )
  await expect
    .poll(async () => {
      const { audio, video } = await received()
      return audio > 0 && video > 0
    })
    .toBe(true)
  console.log('강사 수신 시점의 음성 패킷과 디코딩한 영상 프레임', await received())
  await btn(s, '카메라').click()
  await btn(page, '화면 공유').click()
  await expect
    .poll(() =>
      s.locator('.present video').evaluateAll((els) => (els[0] as HTMLVideoElement)?.videoWidth || 0),
    )
    .toBeGreaterThan(0)
  await btn(page, '화면 공유').click()
  await expect(s.locator('.board')).toBeVisible()
  await btn(page, '카메라').click()
  await expect(s.locator('.cam')).toHaveCount(0)
  await btn(page, '나가기').click()
  await btn(page, '모두의 수업 종료').click()
  await expect(page.getByText('수업이 종료되었습니다.')).toBeVisible()
  await expect(s.getByText('수업이 종료되었습니다.')).toBeVisible()
  await s.close()
})
test('장치 권한 거부 후 다시 시도', async ({ page }) => {
  await page.addInitScript(() => {
    const original = navigator.mediaDevices.getUserMedia.bind(navigator.mediaDevices)
    navigator.mediaDevices.getUserMedia = async () => {
      navigator.mediaDevices.getUserMedia = original
      throw new DOMException('권한 거부', 'NotAllowedError')
    }
  })
  await page.goto('/')
  await btn(page, '카메라').click()
  await expect(page.getByRole('alert')).toContainText('권한')
  await btn(page, '카메라').click()
  await expect(btn(page, '카메라')).toHaveAttribute('aria-pressed', 'true')
})
test('수업 소켓 강제 단절 후 자동 재입장 및 중복 방지', async ({ page, browser }) => {
  let cut = () => {}
  await page.routeWebSocket('**/socket', (socket) => {
    const server = socket.connectToServer()
    cut = () => {
      void server.close()
      void socket.close()
    }
  })
  const s = await pair(page, browser)
  cut()
  await expect(page.getByText(/연결이 끊겨/)).toBeVisible()
  await s.getByLabel('메시지').fill('복구 확인')
  await s.getByLabel('메시지').press('Enter')
  await expect(page.getByText('복구 확인')).toBeVisible()
  await expect(page.getByRole('tab', { name: '참여자 2' })).toBeVisible()
  await expect(btn(page, '화면 공유')).toBeVisible()
  await btn(page, '나가기').click()
  await btn(page, '모두의 수업 종료').press('Enter')
  await expect(s.getByText('수업이 종료되었습니다.')).toBeVisible()
  await s.close()
})
test('모바일, 키보드 전환, 모달 복귀, axe 접근성', async ({ page }) => {
  await page.goto('/')
  for (const width of [1440, 390, 320]) {
    await page.setViewportSize({ width, height: 844 })
    await expect(btn(page, '새 수업 만들기')).toBeVisible()
    expect(await page.evaluate(() => document.documentElement.scrollWidth)).toBe(width)
    if (width < 400) {
      const strip = page.getByRole('region', { name: '참여자 영상 목록' })
      await strip.press('ArrowRight')
      await expect.poll(() => strip.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0)
    }
    const report = await new AxeBuilder({ page }).analyze()
    expect
      .soft(report.violations.map((v) => [v.id, v.nodes[0].target, v.nodes[0].failureSummary]))
      .toEqual([])
  }
  await btn(page, '보드 확대').press('Enter')
  await page.keyboard.press('Escape')
  await expect(btn(page, '보드 확대')).toHaveAttribute('aria-pressed', 'false')
  await btn(page, '새 수업 만들기').press('Enter')
  await expect(page.getByRole('dialog')).toBeVisible()
  await page.keyboard.press('Escape')
  await expect(btn(page, '새 수업 만들기')).toBeFocused()
  await page.getByRole('tab', { name: '채팅' }).press('ArrowRight')
  await expect(page.getByRole('tab', { name: '참여자 5' })).toBeFocused()
  await expect(btn(page, '출석부 CSV 저장')).toBeVisible()
})
test('강사 퇴장 후 같은 탭 복귀, 빈 수업에서 역할 유지', async ({ page }) => {
  await page.goto('/')
  await btn(page, '새 수업 만들기').click()
  await page.getByLabel('표시 이름').fill('진행자')
  await btn(page, '강사로 입장').click()
  await btn(page, '빈 보드').click()
  await expect(btn(page, '교안 보기')).toBeVisible()
  await btn(page, '나가기').click()
  await btn(page, '나만 나가기').click()
  await btn(page, '수업 복귀').click()
  await expect(btn(page, '교안 보기')).toBeVisible()
  await expect(page.getByRole('tab', { name: '참여자 1' })).toBeVisible()
  await btn(page, '나가기').click()
  await btn(page, '모두의 수업 종료').press('Enter')
  await expect(page.getByText('수업이 종료되었습니다.')).toBeVisible()
})
if (process.env.DEMO_URL) {
  test('WSS 차단 시 HTTPS 대체 경로와 WSS 참여자의 공동 수업', async ({ page, browser }) => {
    await page.routeWebSocket('**/socket', (socket) => {
      void socket.close()
    })
    const s = await pair(page, browser)
    await expect(page.locator('.badge')).toHaveText('HTTPS')
    await expect(s.locator('.badge')).toHaveText('WSS')
    await btn(s, '손들기').click()
    await expect(page.locator('.tile .raised')).toHaveCount(1)
    await btn(page, '나가기').click()
    await btn(page, '모두의 수업 종료').press('Enter')
    await expect(s.getByText('수업이 종료되었습니다.')).toBeVisible()
    await s.close()
  })
}
