export default function ScoreRing({ score, size = 76 }: { score: number; size?: number }) {
  const r = 42;
  const circumference = 2 * Math.PI * r;
  const filled = (Math.max(0, Math.min(100, score)) / 100) * circumference;
  return (
    <div className="score-ring" style={{ width: size, height: size }} role="img" aria-label={`Chance of a reply: ${score} out of 100`}>
      <svg width={size} height={size} viewBox="0 0 100 100">
        <defs>
          <linearGradient id="thermal" x1="0" y1="0" x2="1" y2="1">
            <stop offset="0%" stopColor="#7DD8F0" />
            <stop offset="55%" stopColor="#FFB020" />
            <stop offset="100%" stopColor="#FF5C1C" />
          </linearGradient>
        </defs>
        <circle cx="50" cy="50" r={r} fill="none" stroke="#121822" strokeWidth="9" />
        <circle
          cx="50" cy="50" r={r} fill="none" stroke="url(#thermal)" strokeWidth="9"
          strokeLinecap="round" strokeDasharray={`${filled} ${circumference}`}
        />
      </svg>
      <div className="score-num">
        <b>{score}</b>
        <span>reply chance</span>
      </div>
    </div>
  );
}
