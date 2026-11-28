'use client';

import { ErrorState } from '@/components/States';

export default function ErrorPage({ error, reset }: { error: Error; reset: () => void }) {
  return (
    <main className="pt-10">
      <ErrorState error={error} retry={reset} />
    </main>
  );
}
