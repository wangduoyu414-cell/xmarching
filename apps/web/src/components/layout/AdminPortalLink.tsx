'use client';

import { adminOrigin } from '@/lib/admin-origin';

export function AdminPortalLink({ label, className }: { label: string; className?: string }) {
  return (
    <a href={adminOrigin()} className={className}>
      {label}
    </a>
  );
}
