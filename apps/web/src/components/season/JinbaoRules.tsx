import { Award, Drum, Music } from 'lucide-react';
import { useLocale, useTranslations } from 'next-intl';
import type { EventDetail } from '@/lib/types';
import { formatMoney } from '@/lib/currency';
import { SectionTitle } from '../ui/SectionTitle';
import { WithExchangeRates } from '../CurrencyProvider';
import { Price } from '../Price';

export function JinbaoFees({ event }: { event: EventDetail }) {
  const t = useTranslations('event');
  const locale = useLocale();
  return (
    <div className="px-5 pt-4">
      <h3 className="font-semibold text-navy">{t('charterFees')}</h3>
      <div className="mt-3 border-l-4 border-brass bg-paper p-3">
        <p className="text-sm font-semibold">{t('internationalTeams')}</p>
        <p className="mt-1">
          <strong className="font-num text-2xl text-navy">USD 200</strong> · {t('perPersonFee')}
        </p>
        <p className="mt-1 text-sm leading-relaxed">{t('itinerary')}</p>
      </div>
      <ul className="mt-3 divide-y divide-line text-sm">
        {event.divisions.map((d) => {
          const unit =
            d.code === 'SOLO'
              ? 'perPersonEntry'
              : ['DCA_TEAM', 'DCA_ENSEMBLE', 'DRUM_BATTLE'].includes(d.code)
                ? 'perTeamFee'
                : 'perTeamEntry';
          return (
            <li key={d.code} className="flex flex-wrap justify-between gap-x-2 gap-y-1 py-2">
              <span>{d.name}</span>
              {d.price && (
                <span className="text-navy">
                  <b>{formatMoney(d.price.base.amount, 'CNY', 2, locale)} CNY</b> · {t(unit)}
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <WithExchangeRates>
        <details className="mt-3 text-sm">
          <summary className="xm-disclosure cursor-pointer text-brass-dark">
            {t('compareCurrency')}
          </summary>
          <p className="my-2 text-muted">{t('fxNote')}</p>
          <ul>
            {event.divisions
              .filter((d) => d.price)
              .map((d) => (
                <li key={d.code} className="flex justify-between gap-2 py-1">
                  <span>{d.name}</span>
                  <Price price={d.price!} />
                </li>
              ))}
          </ul>
        </details>
      </WithExchangeRates>
    </div>
  );
}

type Instrument = [zh: string, en: string, quantity: string];
const percussion: Instrument[] = [
  ['五组定音鼓', 'Five-drum timpani set', '1'],
  ['61 音行进马林巴', '61-note marching marimba', '3'],
  ['52 音行进马林巴', '52-note marching marimba', '3'],
  ['37 音行进电颤琴', '37-note vibraphone', '4'],
  ['44 音行进木琴', '44-note xylophone', '2'],
  ['37 音行进钢片琴', '37-note glockenspiel', '2'],
  ['22 音行进管钟', '22-note chimes', '1'],
  ['40 寸行进交响大鼓', '40″ concert bass drum', '1'],
  ['32 音钟琴', '32-note bells', '1'],
  ['五组爵士鼓', 'Five-piece drum kit', '2'],
  ['小军鼓', 'Snare drum', '1'],
  ['80 cm 民族大红鼓', '80 cm Chinese drum', '4'],
  ['大锣', 'Gong', '1'],
  ['JBMPZ-1310 行进小鼓', 'JBMPZ-1310 marching snare', '20'],
  ['四联行进多音鼓', 'Four-drum marching tenors', '4'],
  ['五联行进多音鼓', 'Five-drum marching tenors', '6'],
  [
    '行进大鼓（16、18、20、22、24 寸，各尺寸）',
    'Marching bass drums (16″, 18″, 20″, 22″, 24″, each size)',
    '5',
  ],
];
const brass: Instrument[] = [
  ['行进大号', 'Marching tuba', '4'],
  ['行进上低音号', 'Marching euphonium', '6'],
  ['行进次中音号', 'Marching baritone', '6'],
  ['行进美音号', 'Mellophone', '6'],
  ['行进圆号', 'Marching horn', '6'],
  ['行进长号', 'Marching trombone', '6'],
];
const prizes: [string, string, number][] = [
  ['行进管乐团', 'Marching band', 28000],
  ['行进打击乐团', 'Marching percussion', 24000],
  ['行进旗舞团', 'Color guard', 5800],
  ['行进笛鼓乐团', 'Fife and drum', 3800],
  ['行进鼓号队', 'Drum corps', 3800],
  ['行进巡游团体', 'Parade band', 2800],
  [
    '组合 · 管乐、打击乐、旗舞、前排、鼓队、打击乐对抗、巡游（每项）',
    'Ensembles · winds, percussion, guard, front ensemble, drumline, battle, parade (each)',
    6500,
  ],
  [
    '个人 · 小鼓、多音鼓、旗舞、指挥杖（每项）',
    'Solo · snare, tenor drums, flag, drum major mace (each)',
    1800,
  ],
  ['特色组 / DCA 国际组（每项）', 'Open / DCA International (each)', 6500],
  ['基础队列技巧 · 大编制', 'Basic drill · large', 3000],
  ['基础队列技巧 · 小编制', 'Basic drill · small', 2000],
];

export function JinbaoRules({ editionLocale }: { editionLocale: string }) {
  const zh = editionLocale.startsWith('zh');
  const choose = (cn: string, en: string) => (zh ? cn : en);
  return (
    <section lang={zh ? 'zh-CN' : 'en'} className="space-y-7">
      <SectionTitle
        title={choose('津宝 2026 · 章程图解', 'Jinbao 2026 · Competition guide')}
        en=""
      />
      <figure className="grid items-center gap-5 sm:grid-cols-[minmax(0,3fr)_minmax(0,2fr)]">
        <div className="field-plan relative grid aspect-[4/3] place-items-center border-2 border-brass bg-navy text-white">
          <span className="absolute inset-x-0 top-1 text-center font-num">40 m</span>
          <span className="absolute right-1 font-num [writing-mode:vertical-rl]">30 m</span>
          <div aria-hidden="true" className="grid w-2/3 grid-cols-6 gap-y-3 justify-items-center">
            {Array.from({ length: 30 }, (_, i) => (
              <i key={i} className="size-2 rounded-full bg-brass-light" />
            ))}
          </div>
        </div>
        <figcaption>
          <strong className="font-serif text-lg">
            {choose('最大表演区域', 'Maximum performance area')}
          </strong>
          <p className="mt-2 text-sm">
            {choose(
              '团体、组合每套节目 5–10 分钟。图中点阵仅示意站位，编队由参赛队设计。',
              'Bands and ensembles perform for 5–10 minutes. The dots illustrate one possible formation.',
            )}
          </p>
        </figcaption>
      </figure>
      <div>
        <h3 className="font-serif text-xl font-bold text-navy">
          {choose('组委会免费提供的乐器', 'Instruments supplied free by the organizer')}
        </h3>
        {[
          { label: choose('打击乐', 'Percussion'), items: percussion, Icon: Drum },
          { label: choose('铜管', 'Brass'), items: brass, Icon: Music },
        ].map(({ label, items, Icon }) => {
          return (
            <details key={label} className="mt-3 card">
              <summary className="xm-disclosure cursor-pointer p-3 text-navy">
                <Icon className="mr-2 inline size-4" aria-hidden="true" />
                {label}
              </summary>
              <ul className="divide-y divide-line border-t border-line px-3">
                {items.map(([cn, en, n]) => (
                  <li key={en} className="flex justify-between gap-3 py-2 text-sm">
                    <span>{choose(cn, en)}</span>
                    <b className="font-num">× {n}</b>
                  </li>
                ))}
              </ul>
            </details>
          );
        })}
        <p className="mt-3 text-sm text-muted">
          {choose(
            '号嘴、笛头、鼓槌、镲片等个人设备及清单以外的器材须自备。',
            'Bring mouthpieces, sticks, cymbals and any equipment not on the list.',
          )}
        </p>
      </div>
      <div>
        <h3 className="font-serif text-xl font-bold text-navy">
          {choose('奖项与荣誉', 'Awards and honours')}
        </h3>
        <ul className="my-4 flex flex-wrap gap-5">
          {[
            [choose('金奖', 'Gold'), '#b48a45'],
            [choose('银奖', 'Silver'), '#87919b'],
            [choose('铜奖', 'Bronze'), '#a66d48'],
          ].map(([award, color]) => (
            <li key={award} className="inline-flex items-center gap-1.5 font-semibold">
              <Award className="size-6" color={color} aria-hidden="true" />
              {award}
            </li>
          ))}
        </ul>
        <p className="text-sm leading-relaxed">
          {choose(
            '团体、组合获奖团队获铭牌和证书，获奖队员获证书。国际组获奖团队另获 DCA 锦标赛奖杯。',
            'Winning bands and ensembles receive plaques and certificates. Winning participants receive certificates. DCA International teams also receive the championship trophy.',
          )}
        </p>
        <details className="mt-3 card p-3">
          <summary className="xm-disclosure cursor-pointer font-semibold">
            {choose('金奖第一名实物奖品价值', 'Value of prizes for first-place gold winners')}
          </summary>
          <ul className="mt-3 divide-y divide-line">
            {prizes.map(([cn, en, n]) => (
              <li key={en} className="flex justify-between gap-4 py-2 text-sm">
                <span>{choose(cn, en)}</span>
                <b className="shrink-0 font-num text-brass-dark">CNY {n.toLocaleString('en-US')}</b>
              </li>
            ))}
          </ul>
        </details>
      </div>
      <p className="border-l-2 border-brass pl-3 text-sm text-muted">
        {choose(
          '依据组委会 2026 年 3 月 6 日章程第十、十二至十四条。',
          'Source: organizing committee regulations, March 6, 2026, articles 10 and 12–14.',
        )}
      </p>
    </section>
  );
}
