import { useFormatter, useTranslations } from 'next-intl';
import { Enso } from '../brand/Enso';
import { Logo } from '../ui/Logo';

export function MembershipPass({
  name,
  number,
  level,
  validTo,
}: {
  name: string;
  number: string;
  level: string;
  validTo: string | null;
}) {
  const t = useTranslations('membership'),
    me = useTranslations('me'),
    format = useFormatter();
  return (
    <section className="membership-pass relative overflow-hidden rounded-lg border border-teng/70 bg-navy p-6 text-white sm:p-8">
      <Logo position="membership" tone="light" className="h-8" />
      <h2 className="mt-5 font-serif text-2xl font-bold">{t('memberCard')}</h2>
      <p className="mt-3 font-semibold">{[name, level].filter(Boolean).join(' · ')}</p>
      <p className="mt-1 break-all font-num text-xl tracking-wider text-teng">{number}</p>
      <p className="relative z-10 mt-4 text-sm text-white/85">
        {validTo
          ? me('validTo') + ' · ' + format.dateTime(new Date(validTo), { dateStyle: 'medium' })
          : t('noExpiry')}
      </p>
      <span
        aria-hidden="true"
        data-in=""
        className="pointer-events-none absolute bottom-3 right-3 size-16 opacity-60"
      >
        <Enso variant="stamp" className="size-full" />
      </span>
    </section>
  );
}
