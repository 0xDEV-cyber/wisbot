export function WisdomLogo({ compact = false }: { compact?: boolean }) {
  return (
    <span className="inline-flex items-center gap-2.5 select-none whitespace-nowrap shrink-0">
      <svg
        width="30"
        height="30"
        viewBox="0 0 32 32"
        fill="none"
        xmlns="http://www.w3.org/2000/svg"
        aria-hidden="true"
        className="shrink-0"
      >
        <rect width="32" height="32" rx="8" fill="#2563EB" />
        <path
          d="M8.5 11.5L12.2 21L16 12.5L19.8 21L23.5 11.5"
          stroke="#FFFFFF"
          strokeWidth="2.4"
          strokeLinecap="round"
          strokeLinejoin="round"
        />
        <circle cx="16" cy="8.5" r="1.4" fill="#93C5FD" />
      </svg>
      {!compact && (
        <span className="font-display text-[17px] font-bold tracking-[0.04em] text-white">
          WISDOM BOT
        </span>
      )}
    </span>
  );
}
