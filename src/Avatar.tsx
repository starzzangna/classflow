export const colors = ['#cfc1ff', '#a3d9fd', '#ffd7ad', '#a6e5d9', '#ffbfd4', '#b8c4ef']
export function Avatar({ i }: { i: number }) {
  const n = i % 6
  const hair = ['#2c2236', '#302e40', '#783e33', '#392734', '#242039', '#362944'][n]
  const skin = ['#ffd1b6', '#ffc79b', '#ffcbab', '#eaa274', '#ffdbbf', '#f8b793'][n]
  const shirt = ['#6848d8', '#2460ad', '#f16b47', '#136860', '#ed5386', '#57429f'][n]
  return (
    <svg aria-hidden="true" viewBox="0 0 100 100" className="avatar">
      <circle cx="50" cy="50" r="50" fill={colors[n]} />
      {n % 2 === 0 && <path fill={hair} d="M18 83Q22 60 20 38C19 -2 79 -2 80 38L85 82Q50 96 18 83" />}
      {n === 4 && <circle cx="52" cy="17" r="16" fill={hair} />}
      <path d="M7 108Q9 76 42 73H58Q90 76 93 108" fill={shirt} />
      <path d="M41 60H59V77Q50 89 41 77Z" fill={skin} />
      <path d="M41 60H59V70Q52 79 41 71Z" fill="#b9523a" opacity=".32" />
      <g fill={skin}>
        <circle cx="25" cy="49" r="6" />
        <circle cx="75" cy="49" r="6" />
        <rect x="25" y="17" width="50" height="55" rx="24" />
      </g>
      <path
        fill={hair}
        d={
          [
            'M23 48Q12 13 49 8Q84 8 77 46Q62 36 56 22Q49 37 23 42',
            'M23 44Q14 29 20 21L15 14Q24 17 38 9Q57 1 68 14Q86 13 76 46L66 30Q39 39 29 31Z',
            'M24 50Q15 9 50 8Q84 9 76 49L65 32L63 37H35L36 29Z',
            'M23 43Q11 37 18 25Q13 13 29 13Q36 2 49 9Q64 1 71 13Q87 16 79 29L76 44L68 28Q53 38 33 28Z',
            'M23 47Q14 11 51 9Q83 11 76 48Q60 42 45 23Q42 39 23 47',
            'M23 47Q9 7 50 8Q85 7 76 47Q69 40 67 24Q47 42 25 37Z',
          ][n]
        }
      />
      <g fill="#332538">
        <ellipse cx="40" cy="48" rx="2.3" ry="3.1" />
        <ellipse cx="60" cy="48" rx="2.3" ry="3.1" />
      </g>
      <g fill="#e96960" opacity=".43">
        <ellipse cx="33" cy="55" rx="5" ry="2.8" />
        <ellipse cx="67" cy="55" rx="5" ry="2.8" />
      </g>
      <path d="M44 58Q50 65 56 58" stroke="#8a382d" strokeWidth="2.2" fill="none" strokeLinecap="round" />
      {(n === 0 || n === 3) && (
        <g stroke="#302334" strokeWidth="1.7" fill="none">
          <circle cx="39" cy="48" r="8" />
          <circle cx="61" cy="48" r="8" />
          <path d="M47 47H53M31 46L23 44M69 46L76 44" />
        </g>
      )}
      {n === 0 && <path d="M39 74L50 82L61 74L66 78L58 88L50 82L42 88L34 78" fill="white" />}
    </svg>
  )
}
