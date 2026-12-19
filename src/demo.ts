import { connect, room } from '../shared/room'
export function sample() {
  const start = Date.now() - 753000
  const r = room('인터랙션 디자인 기초', '0', start)
  ;['한지안', '김도윤', '윤서연', '이준호', '최유진'].forEach((name, i) => {
    connect(r, String(i), name, 'demo', start + i * 5000)
  })
  r.people[2].hand = true
  r.chat = [
    ['0', '오늘은 베지어 곡선을 직접 움직여 볼게요.'],
    ['1', '점 네 개가 각각 어떤 역할을 하나요?'],
    ['0', '양 끝은 시작점과 끝점이고, 가운데 두 점이 곡선의 방향을 정해요.'],
    ['4', '주황색 점을 옮기니까 곡선이 부드럽게 바뀌네요!'],
    ['2', '두 조절점을 교차하면 어떻게 되나요?'],
    ['3', '저도 한번 해볼게요 🙌'],
  ].map(([by, text], i) => ({ by, text, time: start + (i + 1) * 97000 }))
  return r
}
