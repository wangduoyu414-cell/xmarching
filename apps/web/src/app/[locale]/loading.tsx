import { useTranslations } from 'next-intl';
import { Metronome } from '@/components/brand/Metronome';

/** 页面加载中：摆动的节拍器。延迟 0.3 秒才淡入，数据很快回来时不会闪一下 */
export default function Loading() {
  const t = useTranslations('pages');
  return (
    <div
      role="status"
      className="flex min-h-[50vh] animate-[fade-in_0.3s_ease_0.3s_both] flex-col items-center justify-center gap-4"
    >
      <Metronome className="h-16 w-14" />
      <span className="text-sm text-muted">{t('loading')}</span>
    </div>
  );
}
