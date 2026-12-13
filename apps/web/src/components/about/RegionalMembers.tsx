'use client';

import { clsx } from 'clsx';
import { ArrowRight } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import { useMemo, useState, type ReactNode } from 'react';
import { Link } from '@/i18n/navigation';
import type { LeaderItem } from '@/lib/types';

/**
 * 省级行政区的方块地图：按省会的大致经纬度排成 9 列 × 9 行，每格一个省份。
 * 代码取 ISO 3166-2:CN 的后两位（后台录入的 regionCode 如 CN-ZJ）。
 */
const TILES = [
  { code: 'HL', col: 8, row: 0, zh: '黑', tw: '黑', en: 'Heilongjiang' },
  { code: 'NM', col: 6, row: 1, zh: '蒙', tw: '蒙', en: 'Inner Mongolia' },
  { code: 'JL', col: 8, row: 1, zh: '吉', tw: '吉', en: 'Jilin' },
  { code: 'XJ', col: 0, row: 2, zh: '新', tw: '新', en: 'Xinjiang' },
  { code: 'NX', col: 3, row: 2, zh: '宁', tw: '寧', en: 'Ningxia' },
  { code: 'SX', col: 4, row: 2, zh: '晋', tw: '晉', en: 'Shanxi' },
  { code: 'BJ', col: 5, row: 2, zh: '京', tw: '京', en: 'Beijing' },
  { code: 'TJ', col: 6, row: 2, zh: '津', tw: '津', en: 'Tianjin' },
  { code: 'LN', col: 7, row: 2, zh: '辽', tw: '遼', en: 'Liaoning' },
  { code: 'QH', col: 1, row: 3, zh: '青', tw: '青', en: 'Qinghai' },
  { code: 'GS', col: 2, row: 3, zh: '甘', tw: '甘', en: 'Gansu' },
  { code: 'SN', col: 3, row: 3, zh: '陕', tw: '陝', en: 'Shaanxi' },
  { code: 'HE', col: 4, row: 3, zh: '冀', tw: '冀', en: 'Hebei' },
  { code: 'SD', col: 5, row: 3, zh: '鲁', tw: '魯', en: 'Shandong' },
  { code: 'XZ', col: 0, row: 4, zh: '藏', tw: '藏', en: 'Xizang' },
  { code: 'SC', col: 2, row: 4, zh: '川', tw: '川', en: 'Sichuan' },
  { code: 'CQ', col: 3, row: 4, zh: '渝', tw: '渝', en: 'Chongqing' },
  { code: 'HA', col: 4, row: 4, zh: '豫', tw: '豫', en: 'Henan' },
  { code: 'JS', col: 5, row: 4, zh: '苏', tw: '蘇', en: 'Jiangsu' },
  { code: 'SH', col: 6, row: 4, zh: '沪', tw: '滬', en: 'Shanghai' },
  { code: 'YN', col: 2, row: 5, zh: '云', tw: '雲', en: 'Yunnan' },
  { code: 'GZ', col: 3, row: 5, zh: '贵', tw: '貴', en: 'Guizhou' },
  { code: 'HB', col: 4, row: 5, zh: '鄂', tw: '鄂', en: 'Hubei' },
  { code: 'AH', col: 5, row: 5, zh: '皖', tw: '皖', en: 'Anhui' },
  { code: 'ZJ', col: 6, row: 5, zh: '浙', tw: '浙', en: 'Zhejiang' },
  { code: 'GX', col: 3, row: 6, zh: '桂', tw: '桂', en: 'Guangxi' },
  { code: 'HN', col: 4, row: 6, zh: '湘', tw: '湘', en: 'Hunan' },
  { code: 'JX', col: 5, row: 6, zh: '赣', tw: '贛', en: 'Jiangxi' },
  { code: 'FJ', col: 6, row: 6, zh: '闽', tw: '閩', en: 'Fujian' },
  { code: 'TW', col: 7, row: 6, zh: '台', tw: '台', en: 'Taiwan' },
  { code: 'GD', col: 4, row: 7, zh: '粤', tw: '粵', en: 'Guangdong' },
  { code: 'HK', col: 5, row: 7, zh: '港', tw: '港', en: 'Hong Kong' },
  { code: 'HI', col: 3, row: 8, zh: '琼', tw: '瓊', en: 'Hainan' },
  { code: 'MO', col: 4, row: 8, zh: '澳', tw: '澳', en: 'Macao' },
] as const;

type Code = (typeof TILES)[number]['code'];
type Member = Omit<LeaderItem, 'bio'> & { bio: ReactNode; expertId?: string };

function tileCode(regionCode: string | null): Code | null {
  const code = regionCode?.toUpperCase().replace(/^CN-/, '');
  return TILES.some((tile) => tile.code === code) ? (code as Code) : null;
}

function Avatar({ member }: { member: Member }) {
  return (
    <span className="grid size-16 shrink-0 place-items-center overflow-hidden rounded-full bg-surface ring-2 ring-navy ring-offset-2 ring-offset-white">
      {member.avatar ? (
        // eslint-disable-next-line @next/next/no-img-element -- 照片来自 CDN
        <img
          src={member.avatar.url}
          alt=""
          loading="lazy"
          className="size-full object-cover object-top"
        />
      ) : (
        <span aria-hidden="true" className="font-serif text-2xl font-bold text-navy">
          {[...member.name][0]}
        </span>
      )}
    </span>
  );
}

/**
 * Xmarching 中国区优秀行进人（11 月调整“关于我们”）：照片、姓名、地区（中国 · 浙江）、联盟职务。
 * 左边是省份方块地图，有人的省份标出人数，点一下只看这个省份。
 */
export function RegionalMembers({ members }: { members: Member[] }) {
  const t = useTranslations('about');
  const profiles = useTranslations('experts');
  const locale = useLocale();
  const [selected, setSelected] = useState<Code | null>(null);
  const counts = useMemo(() => {
    const map = new Map<Code, number>();
    for (const member of members) {
      const code = tileCode(member.regionCode);
      if (code) map.set(code, (map.get(code) ?? 0) + 1);
    }
    return map;
  }, [members]);
  const shown = selected
    ? members.filter((member) => tileCode(member.regionCode) === selected)
    : members;
  const label = (tile: (typeof TILES)[number]) =>
    locale === 'zh-TW' ? tile.tw : locale.startsWith('zh') ? tile.zh : tile.code;

  return (
    <div
      className={clsx(
        'grid gap-10 lg:gap-12',
        counts.size > 0 && 'lg:grid-cols-[22rem_minmax(0,1fr)]',
      )}
    >
      <div hidden={counts.size === 0}>
        <div
          role="group"
          aria-label={t('regionalMap')}
          className="grid grid-cols-9 gap-1"
          style={{ gridTemplateRows: 'repeat(9, minmax(0, 1fr))' }}
        >
          {TILES.map((tile) => {
            const count = counts.get(tile.code) ?? 0;
            const style = { gridColumn: tile.col + 1, gridRow: tile.row + 1 };
            const name = locale.startsWith('zh') ? label(tile) : tile.en;
            if (!count)
              return (
                <span
                  key={tile.code}
                  style={style}
                  title={tile.en}
                  className="grid aspect-square place-items-center rounded-[3px] bg-card text-[0.7rem] text-faint ring-1 ring-line"
                >
                  {label(tile)}
                </span>
              );
            const active = selected === tile.code;
            return (
              <button
                key={tile.code}
                type="button"
                style={style}
                aria-pressed={active}
                aria-label={t('regionalTile', { name: tile.en, count })}
                title={name}
                onClick={() => setSelected(active ? null : tile.code)}
                className={clsx(
                  'relative grid aspect-square place-items-center rounded-[3px] text-xs font-semibold transition-colors',
                  active
                    ? 'bg-teng text-navy ring-2 ring-navy'
                    : 'bg-navy text-white hover:bg-[#20476f]',
                )}
              >
                {label(tile)}
                <span className="absolute bottom-0 right-0.5 font-num text-[0.6rem] leading-tight opacity-80">
                  {count}
                </span>
              </button>
            );
          })}
        </div>
        <p className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted">
          <span className="inline-flex items-center gap-1.5">
            <span aria-hidden="true" className="size-3 rounded-[2px] bg-navy" />
            {t('regionalLegend')}
          </span>
          {selected && (
            <button
              type="button"
              onClick={() => setSelected(null)}
              className="text-navy underline underline-offset-4"
            >
              {t('regionalAll')}
            </button>
          )}
        </p>
      </div>
      <ul className="grid min-w-0 content-start gap-6 sm:grid-cols-2">
        {shown.map((member) => (
          <li
            key={member.id}
            className={clsx(
              'grid min-w-0 grid-cols-[auto_minmax(0,1fr)] content-start items-center gap-x-4 [overflow-wrap:anywhere]',
              (member.position === 'PRESIDENT' || !!member.bio) && 'sm:col-span-2',
            )}
          >
            <Avatar member={member} />
            <div className="min-w-0">
              <h3 className="font-serif text-lg font-bold text-navy">{member.name}</h3>
              <span className="block text-sm text-muted">
                {[member.country.name, member.region].filter(Boolean).join(' · ')}
              </span>
              {member.positionLabel && (
                <span className="mt-1 inline-block max-w-full rounded-btn px-1.5 py-0.5 text-xs font-semibold text-navy ring-1 ring-navy/40">
                  {member.positionLabel}
                </span>
              )}
            </div>
            {(member.bio || member.expertId) && (
              <div className="col-span-full mt-3 min-w-0 sm:col-start-2">
                {member.bio}
                {member.expertId && (
                  <Link
                    href={`/experts/${member.expertId}`}
                    className="link-yard min-h-11 max-w-full text-sm"
                  >
                    <span>
                      <span className="sr-only">{member.name} · </span>
                      {t('hallTitle')} · {profiles('viewProfile')}
                    </span>
                    <ArrowRight aria-hidden="true" className="size-4 shrink-0" />
                  </Link>
                )}
              </div>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
