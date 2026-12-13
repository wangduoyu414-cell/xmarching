import { websiteReader } from '@/i18n/website-reader';
import { ArrowRight } from 'lucide-react';
import { useTranslations } from 'next-intl';
import { Link } from '@/i18n/navigation';
import { Reveal } from '../brand/Reveal';
import { SectionTitle } from '../ui/SectionTitle';

const NODES = [
  { key: 'origin', label: null },
  { key: 'y2008', label: '2008' },
  { key: 'y2015', label: '2015' },
  { key: 'y2024', label: '2024' },
  { key: 'y2025', label: '2025' },
] as const;

/** 开场的“朋友圈”：几个点连成网 */
function Circle() {
  const dots: [number, number][] = [
    [8, 22],
    [22, 8],
    [36, 18],
    [30, 34],
    [14, 36],
  ];
  return (
    <svg viewBox="0 0 44 44" aria-hidden="true" className="h-9 w-9 text-brass">
      {dots.map(([x, y], index) =>
        dots
          .slice(index + 1)
          .map(([x2, y2]) => (
            <line
              key={`${x}-${y}-${x2}-${y2}`}
              x1={x}
              y1={y}
              x2={x2}
              y2={y2}
              stroke="currentColor"
              strokeOpacity={0.45}
            />
          )),
      )}
      {dots.map(([x, y]) => (
        <circle key={`${x}-${y}`} cx={x} cy={y} r={3.5} fill="currentColor" />
      ))}
    </svg>
  );
}

/**
 * 联盟故事：从专家的朋友圈出发，沿一条巡游路线走过 2008、2015、2024、2025（基础文案“品牌介绍”）。
 * 每个节点插一面三角旗，进入视口时依次展开。
 */
export function StoryTimeline({ more = true }: { more?: boolean }) {
  const t = useTranslations('home');
  const about = useTranslations('about');
  const years = websiteReader(more ? t : about);
  const story = (key: Parameters<typeof t>[0]) => (more ? t(key) : years.text(key, t(key)));
  return (
    <section className="py-14 md:py-20">
      <Reveal className="container-content">
        <SectionTitle
          title={story('storyTitle')}
          captionSlot={more ? 'home.our_story' : 'about.our_story'}
          en="Our Story"
          action={
            more && (
              <Link href="/about" className="link-yard">
                {t('aboutMore')}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            )
          }
        />
        <ol className="relative grid gap-8 border-l-2 border-dashed border-navy/30 pl-6 md:grid-cols-5 md:gap-6 md:border-l-0 md:border-t-2 md:pl-0 md:pt-8">
          {NODES.map(({ key, label }) => (
            <li key={key} className="relative">
              <Reveal className="group/year absolute -left-[26px] top-1 h-7 md:-top-[60px] md:left-0">
                <span aria-hidden="true" className="flex h-7 items-start border-l-2 border-navy">
                  <span className="h-3.5 w-5 origin-left bg-accent [clip-path:polygon(0_0,100%_50%,0_100%)] motion-safe:group-data-[in]/year:animate-[pennant-wave_1s_ease-in-out_1]" />
                </span>
              </Reveal>
              <div className="flex h-10 items-end">
                {label ? (
                  <span className="font-num text-3xl leading-none text-brass">
                    {years.text('story.' + key + '.year', label)}
                  </span>
                ) : (
                  <Circle />
                )}
              </div>
              <h3 className="mt-3 font-serif text-lg font-bold leading-snug text-navy">
                {story(`story.${key}.title`)}
              </h3>
              <p className="mt-2 text-sm leading-relaxed text-muted">
                {story(`story.${key}.text`)}
              </p>
            </li>
          ))}
        </ol>
      </Reveal>
    </section>
  );
}
