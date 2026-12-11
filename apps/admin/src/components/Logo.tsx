/** 品牌标识：藏青方块里的白色 X（与官网一致） */
export function LogoMark({ size = 28, color = '#1a3a5c' }: { size?: number; color?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" aria-hidden="true">
      <rect width="32" height="32" rx="3" fill={color} />
      <path
        d="M9 8h4.2l2.8 4.6L18.8 8H23l-4.9 7.9L23.2 24H19l-3-4.9-3 4.9H8.8l5.1-8.1z"
        fill="#fff"
      />
    </svg>
  );
}
