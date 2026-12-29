interface SmartFarmLogoProps {
  size?: 'sm' | 'md' | 'lg';
  showWordmark?: boolean;
  light?: boolean;
}

export function SmartFarmLogo({ size = 'md', showWordmark = true, light = false }: SmartFarmLogoProps) {
  const boxSize = size === 'sm' ? 'w-8 h-8' : size === 'lg' ? 'w-11 h-11' : 'w-9 h-9';
  const textSize = size === 'sm' ? 'text-base' : size === 'lg' ? 'text-2xl' : 'text-lg';

  return (
    <div className="inline-flex items-center gap-2.5 shrink-0 select-none">
      <div
        className={`${boxSize} rounded-xl bg-[#14532D] flex items-center justify-center shrink-0`}
        aria-hidden="true"
      >
        <svg viewBox="0 0 32 32" className="w-5 h-5" fill="none">
          {/* Original geometric leaf + precision water drop mark */}
          <path
            d="M16 4.5C11.2 10.1 8 14.3 8 18.8C8 23.2 11.6 26.8 16 26.8C20.4 26.8 24 23.2 24 18.8C24 14.3 20.8 10.1 16 4.5Z"
            stroke="#38BDF8"
            strokeWidth="2.2"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
          <path
            d="M16 11.5V22.5M16 17.5C16 14.8 18.2 13 20.6 13M16 20C16 17.6 14 16 11.8 16"
            stroke="#ECFDF5"
            strokeWidth="2"
            strokeLinecap="round"
          />
        </svg>
      </div>
      {showWordmark && (
        <span
          className={`${textSize} font-bold tracking-tight whitespace-nowrap shrink-0 ${
            light ? 'text-white' : 'text-slate-900'
          }`}
          style={{ fontFamily: 'var(--font-display)' }}
        >
          SmartFarm
        </span>
      )}
    </div>
  );
}
