/** 게임명의 "BANG!" 부분 (블루 아카이브 로고 옆에 붙이는 표식) */
export default function BangMark({ className = '' }) {
  // 총구 섬광 같은 별 모양 (16갈래)
  const burst = Array.from({ length: 32 }, (_, k) => {
    const r = k % 2 ? 62 : 96
    const a = (Math.PI * 2 * k) / 32 - Math.PI / 2
    return `${(110 + Math.cos(a) * r * 1.25).toFixed(1)},${(92 + Math.sin(a) * r).toFixed(1)}`
  }).join(' ')
  return (
    <svg className={className} viewBox="0 0 560 190" role="img" aria-label="BANG!">
      <defs>
        <linearGradient id="bang-fill" x1="0" y1="0" x2="0" y2="1">
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.55" stopColor="#e0f6ff" />
          <stop offset="1" stopColor="#7cd3fb" />
        </linearGradient>
        <linearGradient id="bang-burst" x1="0" y1="0" x2="1" y2="1">
          <stop offset="0" stopColor="#ff8fb1" />
          <stop offset="1" stopColor="#ff4f7b" />
        </linearGradient>
        <filter id="bang-glow" x="-20%" y="-30%" width="140%" height="160%">
          <feGaussianBlur in="SourceAlpha" stdDeviation="7" result="b" />
          <feFlood floodColor="#5fd4ff" floodOpacity="0.85" />
          <feComposite in2="b" operator="in" result="g" />
          <feMerge>
            <feMergeNode in="g" />
            <feMergeNode in="SourceGraphic" />
          </feMerge>
        </filter>
      </defs>
      <g filter="url(#bang-glow)">
        <polygon points={burst} fill="url(#bang-burst)" stroke="#fff" strokeWidth="5" strokeLinejoin="round" transform="rotate(-8 110 92)" />
        <g transform="translate(0 0) skewX(-14)">
          <text
            x="96"
            y="148"
            fontFamily="'Pretendard', 'Arial Black', 'Segoe UI', sans-serif"
            fontWeight="900"
            fontSize="142"
            letterSpacing="-4"
            fill="url(#bang-fill)"
            stroke="#0d2c52"
            strokeWidth="12"
            strokeLinejoin="round"
            paintOrder="stroke"
          >
            BANG
            <tspan fill="#ff5c8a" stroke="#fff" strokeWidth="9">!</tspan>
          </text>
        </g>
      </g>
    </svg>
  )
}
