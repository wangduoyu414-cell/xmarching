import type { ReactNode } from 'react';
import { Link } from '@/i18n/navigation';

/** A name-only result does not create a public team profile. */
export function ResultTeamLink({
  team,
  children,
  className,
}: {
  team: { slug: string; publicProfile?: boolean };
  children: ReactNode;
  className?: string;
}) {
  return team.publicProfile === false ? (
    <span className={className}>{children}</span>
  ) : (
    <Link href={`/teams/${team.slug}`} className={className}>
      {children}
    </Link>
  );
}
