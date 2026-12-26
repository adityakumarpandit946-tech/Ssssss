export function TitleLockup() {
  return (
    <div className="select-none" aria-label="Highway Racer 3D">
      <svg
        viewBox="0 0 380 86"
        className="w-[240px] sm:w-[320px] h-auto drop-shadow-[0_6px_18px_rgba(0,0,0,0.65)]"
        role="img"
        aria-hidden="true"
      >
        <defs>
          <linearGradient id="hrTitleGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#fef08a" />
            <stop offset="52%" stopColor="#f59e0b" />
            <stop offset="100%" stopColor="#ea580c" />
          </linearGradient>
          <linearGradient id="hrStripeGrad" x1="0%" y1="0%" x2="100%" y2="0%">
            <stop offset="0%" stopColor="#f59e0b" />
            <stop offset="60%" stopColor="#ef4444" />
            <stop offset="100%" stopColor="#ef4444" stopOpacity="0" />
          </linearGradient>
        </defs>

        {/* Speed chevron accent */}
        <polygon points="4,12 22,12 14,34 -4,34" fill="#f59e0b" />
        <polygon points="27,12 37,12 29,34 19,34" fill="#ef4444" />

        <text
          x="46"
          y="33"
          fill="#f8fafc"
          fontFamily="Chakra Petch, sans-serif"
          fontWeight="700"
          fontSize="24"
          fontStyle="italic"
          letterSpacing="3"
        >
          HIGHWAY
        </text>

        <text
          x="2"
          y="69"
          fill="url(#hrTitleGrad)"
          fontFamily="Chakra Petch, sans-serif"
          fontWeight="700"
          fontSize="44"
          fontStyle="italic"
          letterSpacing="1.5"
        >
          RACER
        </text>

        <text
          x="162"
          y="69"
          fill="#38bdf8"
          fontFamily="Chakra Petch, sans-serif"
          fontWeight="700"
          fontSize="44"
          fontStyle="italic"
          letterSpacing="1"
        >
          3D
        </text>

        {/* Racing baseline rule */}
        <polygon points="2,77 248,77 242,82 0,82" fill="url(#hrStripeGrad)" />
      </svg>
    </div>
  );
}
