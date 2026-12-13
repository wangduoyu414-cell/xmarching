'use client';

import { CritiquePlayer, isPersonaKey, SkillTagChips } from '@xmarching/community-ui';
import { useTranslations } from 'next-intl';
import type { ClinicComment, ClinicSubmission } from '@/lib/types';

/**
 * 看片会单条投稿的视频与时间锚点点评区（WP2.4 / FR-57）：
 * 复用 @xmarching/community-ui 的 CritiquePlayer，与学堂看片会保持同一套视频锚点交互。
 */
export function ClinicSubmissionViewer({
  submission,
  comments,
  skills,
}: {
  submission: ClinicSubmission;
  comments: ClinicComment[];
  skills: Record<string, string>;
}) {
  const t = useTranslations('clinics');
  const tq = useTranslations('qa');

  return (
    <article className="card overflow-hidden">
      <div className="border-b border-line bg-surface/50 px-5 py-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs font-semibold text-muted">{t('questions')}</p>
          <span className="font-num text-xs text-muted">
            {t('reviewCount', { count: submission.reviewCount })}
          </span>
        </div>
        <p className="mt-1.5 whitespace-pre-line text-sm leading-relaxed text-ink">
          {submission.questions}
        </p>
        {submission.skillSummary.length > 0 && (
          <SkillTagChips
            tags={submission.skillSummary}
            names={skills}
            variant="pill"
            className="mt-2.5"
          />
        )}
      </div>

      <div className="p-5">
        <CritiquePlayer
          submissionId={submission.id}
          anchors={submission.anchors}
          comments={comments}
          layout="split"
          labels={{
            playVideo: t('playVideo'),
            loadingVideo: t('loadingVideo'),
            videoError: t('videoError'),
            retryVideo: t('retryVideo'),
            previous: t('previous'),
            next: t('next'),
            skills,
            critiquesTitle: t('critiques'),
            critiquesEmpty: t('critiquesEmpty'),
            verifiedLabel: tq('verified'),
            personaLabel: (p) => (isPersonaKey(p) ? tq(`persona.${p}`) : p),
          }}
        />
      </div>
    </article>
  );
}
