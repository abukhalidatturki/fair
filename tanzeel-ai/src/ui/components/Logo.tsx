// Знак Tanzeel AI: восьмиконечная звезда (традиционный геометрический мотив)
// с раскрытой книгой внутри. Собственный рисунок.
export function LogoMark({ size = 32 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 64 64" aria-hidden="true">
      <rect width="64" height="64" rx="16" fill="var(--brand-bg)" />
      <g fill="none" stroke="var(--brand)" strokeWidth="2.6" strokeLinejoin="round">
        <rect x="17" y="17" width="30" height="30" rx="2" />
        <rect x="17" y="17" width="30" height="30" rx="2" transform="rotate(45 32 32)" />
        <path d="M24 37c3-1.6 5.5-1.6 8 0 2.5-1.6 5-1.6 8 0v-9c-3-1.6-5.5-1.6-8 0-2.5-1.6-5-1.6-8 0z" />
        <path d="M32 28v9" />
      </g>
    </svg>
  );
}

export function Logo() {
  return (
    <div className="logo">
      <LogoMark size={30} />
      <span>
        Tanzeel <b>AI</b>
      </span>
    </div>
  );
}
