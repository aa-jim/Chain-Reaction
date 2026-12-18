import type { SVGProps } from 'react';

/** Folded page glyph from the Figma print mark (node 1:7). */
export function FoldMark({ size = 18, ...props }: SVGProps<SVGSVGElement> & { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 18 18"
      fill="none"
      aria-hidden="true"
      focusable="false"
      {...props}
    >
      <path
        d="M11 13L8 15L3 14V4L8 5M11 13L15 14V4L11 3L8 5M8 5V15M11 3V13"
        stroke="currentColor"
        strokeWidth="1.4"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Six seat insignia glyphs, indexed by seat (0..5). Drawn in currentColor. */
export function SeatGlyph({ seat, size = 18 }: { seat: number; size?: number }) {
  const index = ((seat % 6) + 6) % 6;
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 16 16"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      {index === 0 ? (
        <path
          d="M8 1.2L9.7 6.3L14.8 8L9.7 9.7L8 14.8L6.3 9.7L1.2 8L6.3 6.3Z"
          fill="currentColor"
        />
      ) : null}
      {index === 1 ? (
        <>
          <path d="M8 1.6L14.4 8L8 14.4L1.6 8Z" stroke="currentColor" strokeWidth="1.5" />
          <path d="M8 5.1L10.9 8L8 10.9L5.1 8Z" fill="currentColor" />
        </>
      ) : null}
      {index === 2 ? (
        <g fill="currentColor">
          <circle cx="8" cy="3.6" r="2" />
          <circle cx="12.1" cy="6.6" r="2" />
          <circle cx="10.5" cy="11.5" r="2" />
          <circle cx="5.5" cy="11.5" r="2" />
          <circle cx="3.9" cy="6.6" r="2" />
          <circle cx="8" cy="8" r="1.3" fill="var(--c-paper)" />
        </g>
      ) : null}
      {index === 3 ? (
        <path
          d="M8 1L9.5 6.5L15 8L9.5 9.5L8 15L6.5 9.5L1 8L6.5 6.5Z"
          fill="currentColor"
        />
      ) : null}
      {index === 4 ? (
        <g stroke="currentColor" strokeWidth="1.9" strokeLinecap="round">
          <path d="M8 2.2V13.8" />
          <path d="M2.9 5.1L13.1 10.9" />
          <path d="M13.1 5.1L2.9 10.9" />
        </g>
      ) : null}
      {index === 5 ? (
        <path d="M8 1.8L14.2 8L8 14.2L1.8 8Z" stroke="currentColor" strokeWidth="1.6" />
      ) : null}
    </svg>
  );
}
