import type { Topic, Card } from './api'
import { Badge } from './ui'

// 学科小图示均为本地矢量图，和卡片一起加载。
export function Sketch({ topic, card }: { topic: Topic; card: Card }) {
  const ball = /球|比分|进球|扳平|赛场/.test(card.scene + card.title)
  const cup = /咖啡|点餐|餐厅|饮品/.test(card.scene + card.title)
  const subject = topic.domain
  const art = ball ? (
    <g transform="rotate(-16 90 52)">
      <path
        d="M45 29 15 24m24 19L8 40m33 18-20 1m98-43 15-8m-10 15 21-4"
        stroke="#3161ee"
        strokeWidth="3.5"
      />
      <circle cx="89" cy="50" r="36" fill="#fffdf4" />
      <path d="M92 15q28 9 26 36-4 25-34 30c23 7 42-11 41-31q-1-31-33-35" fill="#dbe8ff" stroke="none" />
      <path
        d="M81 43l14-5 11 12-9 14-16-5ZM61 27l11-8 7 5-11 11-9 1ZM54 51l8 6 4 15-7-2ZM84 80l15-4 9 4q-10 6-22 5ZM119 30l-5 11 6 13 5-2q0-12-6-22Z"
        fill="#202a45"
      />
      <path
        d="M95 38 94 24 78 24M94 24 107 19M81 43 68 35 62 57M81 59 66 72l18 8m13-16 2 12m7-26 8-9m6 13-6 15-9 10m9-10 5-1"
        strokeWidth="1.9"
      />
      <circle cx="89" cy="50" r="36" />
    </g>
  ) : cup ? (
    <g transform="rotate(-7 86 58)">
      <ellipse cx="88" cy="82" rx="51" ry="8" fill="#adc7ff" />
      <path d="M110 42q40-9 26 14-6 10-28 11" strokeWidth="7" />
      <path d="M49 39Q50 88 85 83T120 39Z" fill="#ffcf45" />
      <ellipse cx="84" cy="39" rx="35" ry="8" fill="#fff6df" />
      <ellipse cx="84" cy="41" rx="27" ry="5" fill="#a96c47" strokeWidth="1.8" />
      <path d="M77 21C65 14 84 13 77 4m17 19c-9-7 7-10 2-15" stroke="#365dee" strokeWidth="3" />
      <path d="M76 59q0-9 8-3 6-7 8 1t-8 12Z" fill="white" strokeWidth="1.8" />
    </g>
  ) : subject === '语言' ? (
    <g transform="rotate(-7 90 54)">
      <path d="M82 44c7-13 41-14 51-2 13 15 6 29-3 34l3 12-18-7c-16 5-39-13-33-37Z" fill="#4270f1" />
      <path
        d="M76 12c-25 1-42 13-40 33q2 16 19 23l-3 15 19-11c25 4 46-12 47-28Q118 11 76 12Z"
        fill="#ffdb57"
      />
      <path d="M66 32v19m15-19v19m-15-9h14m11 0v9M91 33v1" strokeWidth="4" />
      <path d="M124 59h.1m6 0h.1" stroke="white" strokeWidth="4" />
    </g>
  ) : subject === '计算机' ? (
    <g transform="rotate(-6 90 50)">
      <rect x="43" y="13" width="94" height="62" rx="6" fill="#3e69ed" />
      <rect x="49" y="19" width="82" height="49" rx="3" fill="#fffef7" />
      <path d="M43 75h94l11 8q2 5-7 6H39q-9-1-7-6Z" fill="#ffcf3e" />
      <path d="m74 34-11 10 11 9m31-20 11 10-11 10M96 28 84 58" strokeWidth="4" stroke="#335be4" />
    </g>
  ) : subject === '艺术' ? (
    <g transform="rotate(8 90 52)">
      <path fill="#fbfbff" d="M52 22h75v60H52Z" />
      <path d="M62 57q21-29 18-4t18-9M66 69h38" stroke="#4166ef" strokeWidth="4" />
      <g transform="rotate(26 117 48)">
        <path fill="#ffd342" d="M108 8h17v56l-9 14-8-14Z" />
        <path d="M108 22h17m-17 41h17m-9-41v41" />
        <path fill="#ff9a9a" d="M108 8h17v12h-17Z" />
      </g>
    </g>
  ) : subject === '音乐' ? (
    <g transform="rotate(-6 88 46)">
      <path d="M67 65V26l58-12v46" strokeWidth="5" />
      <path d="M67 26 125 14v13L67 39Z" fill="#4270f1" />
      <ellipse cx="54" cy="70" rx="14" ry="11" fill="#ffd044" />
      <ellipse cx="112" cy="64" rx="14" ry="11" fill="#ffd044" />
    </g>
  ) : (
    <g transform="rotate(-10 91 49)">
      <path d="M78 68C78 58 60 51 61 34Q63 9 90 8q29 1 29 28c-1 18-17 21-17 32Z" fill="#ffda48" />
      <path d="M84 69 79 41q6 8 11-1 5 9 12 0l-7 29" />
      <rect x="77" y="68" width="26" height="16" rx="5" fill="#83a7ff" />
      <path d="M80 76h21m-15 9q5 9 10 0M46 38h-9m100-3 9-5M49 17l-9-7" strokeWidth="3.5" />
    </g>
  )
  return (
    <svg
      viewBox="0 0 180 102"
      className="sketch"
      aria-hidden="true"
      fill="none"
      stroke="#162240"
      strokeWidth="2.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M47 91q34-4 94-2m-76 6 53-1" stroke="#cbdafa" strokeWidth="3" />
      <path
        d="M146 44q0 13-11 14 10 0 11 13 2-13 11-14-10-1-11-13ZM33 67q1 8-8 10 7 0 8 9 0-8 8-9-7 0-8-10Z"
        fill="#ffcf33"
        strokeWidth="1.8"
      />
      {art}
    </svg>
  )
}
export function TopicLabel({ topic }: { topic: Topic }) {
  return (
    <span className="topic-label">
      <Badge name={topic.name} domain={topic.domain} size={16} />
      {topic.name}
    </span>
  )
}
