'use client';

import { useQuery } from '@tanstack/react-query';
import { SponsorBadge } from '@xmarching/community-ui';
import { useState } from 'react';
import { AppBar } from '@/components/AppBar';
import { StampDrop } from '@/components/checkin/StampDrop';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { type CheckIn, checkInErrorText, useCheckIn } from '@/lib/checkin';
import { api, call } from '@/lib/client';
import { sectionLabel } from '@/lib/learn';
import { useMe } from '@/lib/session';
import { CloudBandPanel } from './CloudBandPanel';

const DATE = new Intl.DateTimeFormat('zh-CN', {
  month: 'long',
  day: 'numeric',
  timeZone: 'Asia/Shanghai',
});
const KIND: Record<string, string> = {
  SECTION: '声部挑战',
  FESTIVAL: '节令挑战',
  CLOUD_BAND: '云乐团',
};

/**
 * 挑战（09 §4.2）：看规则，按规则练完就打卡参加。挑战打卡可以每天记次，但一天多次不多算印章天数和出勤。
 */
export function ChallengeView({ id }: { id: string }) {
  const { me, loading } = useMe();
  const [dropped, setDropped] = useState<CheckIn | null>(null);
  const challenge = useQuery({
    queryKey: ['challenge', id],
    queryFn: () => call(() => api.GET('/api/v1/challenges/{id}', { params: { path: { id } } })),
    enabled: Boolean(me),
  });
  const checkIn = useCheckIn(setDropped);
  const c = challenge.data;
  const open = c?.status === 'OPEN';

  return (
    <main className="pb-8">
      <AppBar title="挑战" back="/camps" />
      {loading || (me && challenge.isPending) ? (
        <Skeleton rows={3} />
      ) : !me ? (
        <LoginCard body="登录后参加挑战，按规则练完就打卡。" />
      ) : challenge.isError ? (
        <ErrorState error={challenge.error} retry={() => void challenge.refetch()} />
      ) : (
        c && (
          <section className="px-4 pt-4">
            <p className="text-xs font-semibold text-faint">
              {KIND[c.kind] ?? c.kind}
              {c.sectionCode ? ` · ${sectionLabel(c.sectionCode)}` : ''}
            </p>
            <h1 className="title mt-1 text-[1.375rem] leading-snug">{c.title}</h1>
            <p className="mt-1 text-sm text-muted">
              {DATE.format(new Date(c.startAt))} 至 {DATE.format(new Date(c.endAt))}
              {open ? '' : ' · 已结束'}
            </p>
            {c.sponsor && (
              <SponsorBadge
                variant="bar"
                sponsor={c.sponsor}
                isMinor={me.isMinor}
                noteText="赞助方不参与挑战规则与评选"
                className="mt-3"
              />
            )}
            <div className="card mt-4 px-4 py-4">
              <p className="title text-base">规则</p>
              <p className="mt-2 whitespace-pre-line leading-relaxed">{c.rules}</p>
            </div>
            {open && (
              <>
                <button
                  type="button"
                  disabled={checkIn.isPending}
                  onClick={() =>
                    checkIn.mutate({ method: 'MANUAL', completion: 100, challengeId: c.id })
                  }
                  className="btn btn-flag mt-5"
                >
                  {checkIn.isPending ? '打卡中…' : '练完了，打卡参加'}
                </button>
                <p className="mt-2 text-sm text-muted">老师能看到这是自己打的卡。</p>
              </>
            )}
            {checkIn.isError && (
              <p className="mt-3 text-sm text-zhu">{checkInErrorText(checkIn.error)}</p>
            )}
            {c.kind === 'CLOUD_BAND' && (
              <CloudBandPanel key={me.id + c.id} challengeId={c.id} bpm={c.bpm} />
            )}
          </section>
        )
      )}
      {dropped && <StampDrop checkIn={dropped} onClose={() => setDropped(null)} />}
    </main>
  );
}
