import { WebsiteImage } from '@/components/ui/WebsiteImage';
import { ArrowRight } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { BaseCards } from '@/components/about/AboutSections';
import { Reveal } from '@/components/brand/Reveal';
import { EnsembleGuide } from '@/components/education/EnsembleGuide';
import { ArticleTile } from '@/components/learning/ArticleTile';
import { SceneCsButton } from '@/components/SceneCsButton';
import { PageHeader } from '@/components/ui/PageHeader';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getAbout, getArticles, getCustomerServices } from '@/lib/api';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pages' });
  return {
    title: t('education'),
    ...(await shareCard(locale, t('education'), t('educationSub'))),
    description: t('educationSub'),
    alternates: { languages: alternateLanguages('/education') },
  };
}

/** 基地照片取自素材库“关于我们/行进艺术基地” */
const PHOTOS = [
  { src: '/brand/base-entrance.jpg', key: 'photoEntrance', width: 1200, height: 674 },
  { src: '/brand/base-hall.jpg', key: 'photoHall', width: 1200, height: 900 },
  { src: '/brand/base-lecture.jpg', key: 'photoLecture', width: 1200, height: 619 },
  { src: '/brand/base-classroom.jpg', key: 'photoClassroom', width: 1200, height: 675 },
] as const;

/**
 * 教育（基础文案新增的服务入口）：回答“在哪里学、学什么、跟谁学”——实训基地、走进基地、
 * 声部图鉴、师资培训与最新培训信息。
 */
export default async function EducationPage({ params }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const [t, tp, about, training, sceneCs] = await Promise.all([
    getTranslations('education'),
    getTranslations('pages'),
    getAbout(locale),
    getArticles(locale, { category: 'TRAINING', page: 1, pageSize: 3 }),
    getCustomerServices(locale, 'TRAINING'),
  ]);

  return (
    <>
      <PageHeader
        title={tp('education')}
        captionSlot="education.education"
        en="Education"
        subtitle={tp('educationSub')}
      />

      <Reveal as="section" className="container-content py-12 md:py-16">
        <SectionTitle
          title={t('baseTitle')}
          captionSlot="education.training_base"
          en="Training base"
        />
        <div className="grid items-center gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)]">
          <WebsiteImage
            slotKey="education.photoPlaque"
            src="/brand/base-plaque.jpg"
            alt={t('plaqueAlt')}
            width={900}
            height={693}
            className="w-full shadow-card ring-1 ring-brass/40"
          />
          <div>
            <p className="font-serif text-2xl font-bold leading-snug text-navy md:text-3xl">
              {t('lead')}
            </p>
            <p className="mt-4 leading-relaxed text-muted">{t('leadText')}</p>
            <SceneCsButton items={sceneCs} className="mt-5" />
          </div>
        </div>
      </Reveal>

      <section className="bg-surface py-12 md:py-16">
        <div className="container-content">
          <SectionTitle
            title={t('photosTitle')}
            captionSlot="education.inside_the_base"
            en="Inside the base"
          />
        </div>
        <ul className="container-content flex snap-x snap-mandatory gap-4 overflow-x-auto pb-4 [scrollbar-width:thin] md:grid md:grid-cols-4 md:overflow-visible md:pb-0">
          {PHOTOS.map((photo) => (
            <li key={photo.key} className="w-[72%] shrink-0 snap-start md:w-auto">
              <figure className="m-0">
                <div className="aspect-[4/5] overflow-hidden bg-navy/10">
                  <WebsiteImage
                    slotKey={'education.' + photo.key}
                    src={photo.src}
                    alt={t(photo.key)}
                    width={photo.width}
                    height={photo.height}
                    loading="lazy"
                    className="size-full object-cover transition-transform duration-700 ease-march hover:scale-105"
                  />
                </div>
                <figcaption className="mt-2 flex items-center gap-2 text-sm text-muted">
                  <span aria-hidden="true" className="h-px w-4 bg-brass" />
                  {t(photo.key)}
                </figcaption>
              </figure>
            </li>
          ))}
        </ul>
      </section>

      <EnsembleGuide />

      <section className="border-y border-line bg-card py-12 md:py-16">
        <Reveal className="container-content">
          <SectionTitle
            title={t('teacherTitle')}
            captionSlot="education.teacher_training"
            en="Teacher training"
          />
          <div className="grid gap-8 md:grid-cols-2">
            <p className="leading-relaxed text-ink">{t('teacherText1')}</p>
            <p className="leading-relaxed text-ink">{t('teacherText2')}</p>
          </div>
        </Reveal>
      </section>

      {training.items.length > 0 && (
        <section className="container-content py-12 md:py-16">
          <SectionTitle
            title={t('trainingTitle')}
            captionSlot="education.training_news"
            en="Training news"
            action={
              <Link
                href={{ pathname: '/learning', query: { category: 'TRAINING' } }}
                className="link-yard"
              >
                {t('trainingMore')}
                <ArrowRight className="size-4" aria-hidden="true" />
              </Link>
            }
          />
          <ul className="grid gap-6 md:grid-cols-3">
            {training.items.map((article) => (
              <li key={article.id}>
                <ArticleTile article={article} />
              </li>
            ))}
          </ul>
        </section>
      )}

      <BaseCards bases={about.bases} />
    </>
  );
}
