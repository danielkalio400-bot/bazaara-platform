type SearchLensIconProps = {
  size?: number;
  className?: string;
};

/** BazLens scanner artwork, kept as vectors for sharp small-screen rendering. */
export default function SearchLensIcon({ size = 26, className }: SearchLensIconProps) {
  return (
    <svg
      className={`bz12-lens-icon${className ? ` ${className}` : ''}`}
      width={size}
      height={size}
      viewBox="0 0 28 28"
      fill="none"
      aria-hidden="true"
      focusable="false"
    >
      <g strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
        <path d="M10 4.5H7A2.5 2.5 0 0 0 4.5 7v3" stroke="#ac58ff" />
        <path d="M18 4.5h3A2.5 2.5 0 0 1 23.5 7v3" stroke="#487bff" />
        <path d="M4.5 18v3A2.5 2.5 0 0 0 7 23.5h3" stroke="#10d8e8" />
        <path d="M23.5 18v.5a2.5 2.5 0 0 1-2.5 2.5h-.5" stroke="#e057ff" />
        <path d="M13.5 9a4.5 4.5 0 0 1 0 9" stroke="#7862ff" />
        <path d="M13.5 18a4.5 4.5 0 0 1 0-9" stroke="#41cfff" />
      </g>
      <circle cx="23" cy="23" r="2.2" fill="#28e8cf" />
    </svg>
  );
}
