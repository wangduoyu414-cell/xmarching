import { PageSkeleton } from '@/components/brand/PageSkeleton';
import { Suspense } from 'react';
import { clsx } from 'clsx';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import type { Metadata } from 'next';
import Form from 'next/form';
import { getTranslations, setRequestLocale } from 'next-intl/server';
import { EmptyState } from '@/components/brand/EmptyState';
import { flagTone } from '@/components/brand/FlagTag';
import { ProductTile } from '@/components/shop/ProductTile';
import { inputClass } from '@/components/ui/input-class';
import { PageHeader } from '@/components/ui/PageHeader';
import { getPathname, Link } from '@/i18n/navigation';
import type { AppLocale } from '@/i18n/routing';
import { getProductCategories, getProducts } from '@/lib/api';
import type { ProductSort } from '@/lib/types';
import { alternateLanguages, shareCard } from '@/lib/seo';

type Props = {
  params: Promise<{ locale: AppLocale }>;
  searchParams: Promise<{ category?: string; q?: string; sort?: string; page?: string }>;
};

const PAGE_SIZE = 12;
const SORTS: ProductSort[] = ['newest', 'sales', 'price_asc', 'price_desc'];

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { locale } = await params;
  const t = await getTranslations({ locale, namespace: 'pages' });
  return {
    title: t('shop'),
    ...(await shareCard(locale, t('shop'), t('shopSub'))),
    description: t('shopSub'),
    alternates: { languages: alternateLanguages('/shop') },
  };
}

/**
 * 周边商品（思维导图 #10）：左侧分类像旗杆上挂着三角旗，右侧商品图与价格、排序、页内搜索；
 * 价格默认以人民币显示，启用多币种后支持选择。
 */
export default function ShopPage(props: Props) {
  return (
    <Suspense fallback={<PageSkeleton />}>
      <PageContent {...props} />
    </Suspense>
  );
}

async function PageContent({ params, searchParams }: Props) {
  const { locale } = await params;
  setRequestLocale(locale);
  const query = await searchParams;
  const [t, tp, categories] = await Promise.all([
    getTranslations('shop'),
    getTranslations('pages'),
    getProductCategories(locale),
  ]);
  const category = categories.some((item) => item.slug === query.category)
    ? query.category
    : undefined;
  const sort = SORTS.includes(query.sort as ProductSort) ? (query.sort as ProductSort) : 'newest';
  const q = typeof query.q === 'string' ? query.q.trim().slice(0, 50) || undefined : undefined;
  const requested = Number(query.page);
  const page = Number.isSafeInteger(requested) && requested > 0 ? requested : 1;
  const list = await getProducts(locale, { category, q, sort, page, pageSize: PAGE_SIZE });
  const pages = Math.max(1, Math.ceil(list.total / PAGE_SIZE));
  const href = (patch: { category?: string | null; sort?: string; page?: number }) => {
    const next: Record<string, string> = {};
    const nextCategory = patch.category === null ? undefined : (patch.category ?? category);
    if (nextCategory) next.category = nextCategory;
    if (q) next.q = q;
    const nextSort = patch.sort ?? sort;
    if (nextSort !== 'newest') next.sort = nextSort;
    if (patch.page && patch.page > 1) next.page = String(patch.page);
    return { pathname: '/shop', query: next } as const;
  };

  return (
    <>
      <PageHeader title={tp('shop')} captionSlot="shop.shop" en="Shop" subtitle={tp('shopSub')} />
      <div className="container-content grid grid-cols-1 gap-5 py-6 [overflow-wrap:anywhere] md:py-10 lg:gap-10 lg:grid-cols-[13rem_minmax(0,1fr)]">
        <nav aria-label={t('categories')} className="shop-categories relative lg:pl-4">
          <span
            aria-hidden="true"
            className="absolute bottom-0 left-0 top-0 hidden w-1 rounded-full bg-navy/80 lg:block"
          />
          <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-3">
            <li>
              <Link
                href={href({ category: null, page: 1 })}
                aria-current={!category ? 'page' : undefined}
                className={clsx('flag-tag', flagTone(!category, 'red'))}
              >
                {t('all')}
              </Link>
            </li>
            {categories.map((item) => (
              <li key={item.id}>
                <Link
                  href={href({ category: item.slug, page: 1 })}
                  aria-current={item.slug === category ? 'page' : undefined}
                  className={clsx('flag-tag gap-2', flagTone(item.slug === category, 'red'))}
                >
                  {item.name}
                  <span className="font-num text-[11px] opacity-70">{item.productCount}</span>
                </Link>
              </li>
            ))}
          </ul>
        </nav>

        <div className="min-w-0">
          <div className="mb-5 flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
            <Form
              action={getPathname({ locale, href: '/shop' })}
              className="flex w-full max-w-sm gap-2"
              role="search"
            >
              {category && <input type="hidden" name="category" value={category} />}
              {sort !== 'newest' && <input type="hidden" name="sort" value={sort} />}
              <label className="sr-only" htmlFor="shop-search">
                {t('search')}
              </label>
              <input
                key={q}
                maxLength={50}
                id="shop-search"
                name="q"
                type="search"
                defaultValue={q}
                placeholder={t('searchPlaceholder')}
                className={inputClass()}
              />
              <button type="submit" className="btn btn-navy min-h-11" aria-label={t('search')}>
                <Search className="size-4" aria-hidden="true" />
              </button>
            </Form>
            <ul className="flex flex-wrap gap-x-4 gap-y-1 text-sm" aria-label={t('sort')}>
              {SORTS.map((item) => (
                <li key={item}>
                  <Link
                    href={href({ sort: item, page: 1 })}
                    aria-current={item === sort ? 'true' : undefined}
                    className={clsx(
                      'inline-flex min-h-11 items-center border-b-2 py-1',
                      item === sort
                        ? 'border-accent font-semibold text-navy'
                        : 'border-transparent text-muted hover:text-navy',
                    )}
                  >
                    {t(`sorts.${item}`)}
                  </Link>
                </li>
              ))}
            </ul>
          </div>
          {q && <p className="mb-4 text-sm text-muted">{t('results', { count: list.total, q })}</p>}
          {list.items.length === 0 ? (
            <EmptyState
              text={q ? t('noResults') : t('empty')}
              action={
                q || category || page > 1 ? (
                  <Link href="/shop" className="btn btn-navy">
                    {t('backToShop')}
                  </Link>
                ) : (
                  <Link href="/" className="btn btn-ghost">
                    {tp('backHome')}
                  </Link>
                )
              }
            />
          ) : (
            <ul
              className={clsx(
                'grid grid-cols-2 gap-4 md:grid-cols-3 xl:gap-6',
                list.items.length > 3 && 'xl:grid-cols-4',
              )}
            >
              {list.items.map((product) => (
                <li key={product.id}>
                  <ProductTile product={product} />
                </li>
              ))}
            </ul>
          )}
          {pages > 1 && page <= pages && (
            <nav
              aria-label={t('pagination')}
              className="mt-8 flex flex-wrap items-center justify-center gap-3 text-sm"
            >
              {page > 1 && (
                <Link
                  href={href({ page: page - 1 })}
                  className="inline-flex min-h-11 items-center gap-1 rounded-btn border border-line bg-card px-3 py-2 text-navy hover:border-navy"
                >
                  <ChevronLeft className="size-4" aria-hidden="true" />
                  {t('prev')}
                </Link>
              )}
              <span className="font-num text-base text-brass-dark">
                {page} / {pages}
              </span>
              {page < pages && (
                <Link
                  href={href({ page: page + 1 })}
                  className="inline-flex min-h-11 items-center gap-1 rounded-btn border border-line bg-card px-3 py-2 text-navy hover:border-navy"
                >
                  {t('next')}
                  <ChevronRight className="size-4" aria-hidden="true" />
                </Link>
              )}
            </nav>
          )}
        </div>
      </div>
    </>
  );
}
