/** 场地的码线与队形，仅作底纹，不表示学员的实际站位。 */
export function FieldDiagram({ className }: { className?: string }) {
  return (
    <svg aria-hidden="true" viewBox="0 0 240 132" className={className} fill="none">
      <g transform="translate(120 81) rotate(-17) skewX(16) scale(1 .72)">
        <g stroke="white" strokeOpacity=".25">
          <path d="M-220 -64H220M-220 64H220" />
          <path d="M-220 -57H220M-220 57H220" strokeWidth="6" strokeDasharray="1 7" />
          <path d="M-220 -19H220M-220 19H220" strokeWidth="4" strokeDasharray="1 7" />
          {Array.from({ length: 9 }, (_, i) => (
            <path key={i} d={`M${(i - 4) * 40} -64v128`} />
          ))}
        </g>
        <g strokeLinecap="round" strokeDasharray=".1 9" strokeWidth="4.5">
          <path d="M-114 38 Q-64 -87 0 0 T114 -38" stroke="#f5b731" />
          <path d="M-114 -38 Q-64 87 0 0 T114 38" stroke="#fffcf4" />
          <path
            d="M-70 0Q-51 -28 -32 0Q-51 28 -70 0 M32 0Q51 -28 70 0Q51 28 32 0"
            stroke="#7dc4af"
          />
        </g>
        <circle r="5" fill="#ec5740" />
      </g>
    </svg>
  );
}
