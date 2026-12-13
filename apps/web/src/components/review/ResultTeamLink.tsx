import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';

/** Event permission takes precedence over the independent profile. */
export function ResultTeamLink({
  team,
  children,
  className,
}: {
  team: { slug?: string; publicProfile?: boolean };
  children: ReactNode;
  className?: string;
}) {
  return team.publicProfile === false || !team.slug ? (
    <span className={className}>{children}</span>
  ) : (
    <Link href={`/teams/${team.slug}`} className={className}>
      {children}
    </Link>
  );
}
