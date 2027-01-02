import { AuditOutlined } from '@ant-design/icons';
import { useQuery } from '@tanstack/react-query';
import { lazy, Suspense, useState } from 'react';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { navigationOwner } from '../navigation-memory';

const Assistant = lazy(() => import('./Assistant'));
export function Launcher({ compact }: { compact: boolean }) {
  const { me } = useAuth();
  const owner = navigationOwner(me);
  const [open, setOpen] = useState(false);
  const access = useQuery({
    queryKey: ['assistance', 'catalog', owner],
    queryFn: ({ signal }) =>
      call(() => client.GET('/api/admin/v1/assistance', { signal, cache: 'no-store' }), signal),
    retry: false,
    refetchOnWindowFocus: !open,
    refetchOnReconnect: !open,
  });
  const scenes = access.data?.scenes;
  if (!scenes?.length || (!open && access.isError)) return null;
  return (
    <>
      <button
        className="admin-find"
        type="button"
        aria-label="工作助手"
        title="工作助手"
        onClick={() => setOpen(true)}
      >
        <AuditOutlined />
        <span>{compact ? '助手' : '工作助手'}</span>
      </button>
      {open && (
        <Suspense fallback={<span role="status">载入中</span>}>
          <Assistant key={owner} owner={owner} scenes={scenes} close={() => setOpen(false)} />
        </Suspense>
      )}
    </>
  );
}
