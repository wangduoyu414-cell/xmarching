import { AskLink } from '@/components/account/AskLink';
import { EditorialLinks } from '@/components/content/EditorialLinks';
import { ArrowLeft } from 'lucide-react';
import type { Metadata } from 'next';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { notFound } from 'next/navigation';
import { FlagTag } from '@/components/brand/FlagTag';
import { RichContent } from '@/components/RichContent';
import { SceneCsButton } from '@/components/SceneCsButton';
import { ServiceContact } from '@/components/ServiceContact';
import { ProductGallery } from '@/components/shop/ProductGallery';
import { ProductPurchase } from '@/components/shop/ProductPurchase';
import { SectionTitle } from '@/components/ui/SectionTitle';
import { Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getProduct } from '@/lib/api';
import { alternateLanguages, detailMetadata } from '@/lib/seo';

type Props = { params: Promise<{ locale: AppLocale; slug: string }> };

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale, slug } = await params;
  const product = await getProduct(locale, slug);
  if (!product) return {};
  const languages = Object.fromEntries(
    Object.entries(alternateLanguages(`/shop/${slug}`)).filter(([code]) =>
      product.availableLocales.includes(code),
    ),
  );
  const title = product.seo.title || product.name;
  return {
    ...(await detailMetadata(
      locale,
      title,
      product.seo.description,
      product.subtitle,
      product.cover?.url,
    )),
    alternates: { languages },
    robots: product.isFallback ? { index: false } : undefined,
  };
}

/** 商品详情（思维导图 #11）：商品图、规格与价格、订购方式、介绍、咨询客服 */
export default async function ProductPage({ params }: Props) {
  const { locale, slug } = await params;
  setRequestLocale(locale);
  const [t, product] = await Promise.all([getTranslations('shop'), getProduct(locale, slug)]);
  if (!product) notFound();
  const sceneCs = product.customerServices;
  const images = product.images.length > 0 ? product.images : product.cover ? [product.cover] : [];
  const hasImages = images.length > 0;
  const gallery = <ProductGallery images={images} name={product.name} />;
  const purchase = (
    <div
      className={
        hasImages
          ? 'mt-6 border-t border-dashed border-line pt-6'
          : 'card min-w-0 p-4 [overflow-wrap:anywhere] lg:col-start-2 lg:row-start-1 lg:row-span-2 lg:self-start lg:p-6'
      }
    >
      <ProductPurchase key={product.id} product={product} />
      <SceneCsButton
        items={sceneCs}
        label={product.orderMode === 'CONTACT_ONLY' ? t('consult') : undefined}
        className="mt-4"
      />
    </div>
  );
  const description = product.description && (
    <section className="min-w-0">
      <SectionTitle title={t('details')} captionSlot="shop_slug.details" en="Details" />
      <RichContent html={product.description} />
    </section>
  );

  return (
    <div className="container-content py-4 md:py-8">
      <Link
        href={{ pathname: '/shop', query: { category: product.category.slug } }}
        className="inline-flex min-h-11 items-center gap-1.5 text-sm font-semibold text-navy hover:text-accent"
      >
        <ArrowLeft className="size-4" aria-hidden="true" />
        {product.category.name}
      </Link>
      <div
        className={
          hasImages
            ? 'mt-3 grid grid-cols-1 gap-6 md:grid-cols-2 lg:gap-14'
            : 'mt-6 grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_24rem] lg:grid-rows-[auto_1fr] lg:gap-10'
        }
      >
        {hasImages && gallery}
        <div className="min-w-0 [overflow-wrap:anywhere]">
          {product.badges.length > 0 && (
            <p className="mb-3 flex flex-wrap gap-2">
              {product.badges.map((badge, index) => (
                <FlagTag key={badge} tone={index % 2 ? 'yellow' : 'red'}>
                  {badge}
                </FlagTag>
              ))}
            </p>
          )}
          <h1 className="text-balance font-serif text-[clamp(1.625rem,7vw,1.875rem)] font-bold leading-tight text-navy">
            {product.name}
          </h1>
          {product.subtitle && <p className="mt-2 text-muted">{product.subtitle}</p>}
          {hasImages ? purchase : gallery}
        </div>
        {!hasImages && purchase}
        {!hasImages && description}
      </div>
      <div className="mt-14 grid gap-10 empty:hidden lg:grid-cols-[minmax(0,1fr)_20rem]">
        {hasImages && description}
        {product.customerServices.length > 0 && (
          <aside id="contacts" className="scroll-mt-24 lg:sticky lg:top-24 lg:self-start">
            <section className="card p-5">
              <h2 className="mb-4 font-serif text-lg font-bold text-navy">{t('contactTitle')}</h2>
              <div className="space-y-6">
                {product.customerServices.map((item) => (
                  <div key={item.id}>
                    <ServiceContact item={item} />
                  </div>
                ))}
              </div>
            </section>
          </aside>
        )}
      </div>
      <AskLink type="PRODUCT" id={product.id} name={product.name} />
      <EditorialLinks type="PRODUCT" id={product.id} locale={locale} />
    </div>
  );
}
