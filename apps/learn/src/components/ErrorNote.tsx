'use client';

import Link from 'next/link';
import { errorAction, errorText } from '@/lib/client';

/** 出错说明，被规则挡住时附上“去哪儿处理”的链接（B13） */
export function ErrorNote({ error, className }: { error: unknown; className?: string }) {
  const action = errorAction(error);
  return (
    <p role="alert" className={className}>
      {errorText(error)}
      {action && (
        <>
          {' '}
          <Link href={action.href} className="font-semibold underline underline-offset-2">
            {action.label}
          </Link>
        </>
      )}
    </p>
  );
}
