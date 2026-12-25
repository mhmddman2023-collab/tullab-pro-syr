interface BrandMarkProps {
  size?: number;
  variant?: 'gold' | 'light' | 'purple';
  className?: string;
}

// Bespoke geometric crest for TULLAB PRO combining Syrian 8-point star symmetry
// with an open book emblem inside a double-ring frame.
export function BrandMark({ size = 44, variant = 'gold', className = '' }: BrandMarkProps) {
  const stroke =
    variant === 'gold' ? '#E4C981' : variant === 'purple' ? '#4F2987' : '#FFFFFF';
  const accent =
    variant === 'gold' ? '#D4B46A' : variant === 'purple' ? '#D4B46A' : '#E4C981';

  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 64 64"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <circle cx="32" cy="32" r="29" stroke={stroke} strokeOpacity="0.45" strokeWidth="1.5" />
      <circle cx="32" cy="32" r="24.5" stroke={stroke} strokeOpacity="0.85" strokeWidth="1.25" />
      {/* Subtle 8-point geometric star frame */}
      <path
        d="M32 10L37.8 22.2L50 18L45.8 30.2L58 36L45.8 41.8L50 54L37.8 49.8L32 62"
        stroke={accent}
        strokeOpacity="0.18"
        strokeWidth="1"
        transform="scale(0.68) translate(15, 13)"
      />
      {/* Open Book + Crown / Cap motif */}
      <path
        d="M32 17L46 23.5L32 30L18 23.5L32 17Z"
        stroke={stroke}
        strokeWidth="2"
        strokeLinejoin="round"
        fill={accent}
        fillOpacity="0.18"
      />
      <path
        d="M23 26.2V34.2C23 36.6 27 38.5 32 38.5C37 38.5 41 36.6 41 34.2V26.2"
        stroke={stroke}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M17.5 42.5C21.8 40.5 27 40.5 32 43.2C37 40.5 42.2 40.5 46.5 42.5"
        stroke={accent}
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path d="M32 43.2V48.5" stroke={accent} strokeWidth="1.8" strokeLinecap="round" />
      <path d="M46 23.5V33" stroke={stroke} strokeWidth="1.8" strokeLinecap="round" />
      <circle cx="46" cy="34.2" r="1.8" fill={accent} />
    </svg>
  );
}
