import { Link } from "react-router-dom";

import s from "./index.module.css";

/** A record with bars as its grooves. */
export function LogoMark({ size = 30 }: { size?: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden>
      <circle cx="16" cy="16" r="16" fill="var(--accent)" />
      <g stroke="var(--accent-ink)" strokeWidth="2.6" strokeLinecap="round">
        <path d="M7.5 14v4M11.75 10.5v11M16 7.5v17M20.25 11.5v9M24.5 14v4" />
      </g>
    </svg>
  );
}

export function Logo() {
  return (
    <Link to="/" className={s.logo}>
      <LogoMark />
      Your Spotify
    </Link>
  );
}
