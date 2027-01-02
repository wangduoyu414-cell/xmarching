import { homeOrder } from '@xmarching/community-ui/website-design';
import type { Bilingual } from '../i18n';
import { displayCatalog, type DisplayKey } from '../content/display-catalog';
import { canOpenDailyAbout, dailyAboutEditor } from './dailyContent';

type Can = (key: string) => boolean;
type Position = { group?: string; query?: string; focus?: 'story' | 'partners' | 'drafts' };
export interface DeskItem {
  key: string;
  label: Bilingual;
  href?: string;
  position?: Position;
  catalog?: DisplayKey;
}
export interface DeskGroup {
  key: string;
  label: Bilingual;
  items: DeskItem[];
}
export function dailyGroups(can: Can): DeskGroup[] {
  const settings = can('setting:content') || can('setting:write');
  const website = settings || can('website:publish');
  const news = can('article:read'),
    events = can('event:read'),
    product = can('product:read'),
    about = canOpenDailyAbout(can);
  const item = (key: string, label: Bilingual): DeskItem => ({ key, label });
  const aboutLink = { ...item('page', ['联盟介绍', 'About introduction']), href: dailyAboutEditor };
  const position = (key: string, label: Bilingual, options: Position): DeskItem => ({
    ...item(key, label),
    position: options,
  });
  const group = (key: string, label: Bilingual, entries: (DeskItem | false)[]) => ({
    key,
    label,
    items: entries.filter((x): x is DeskItem => !!x),
  });
  const catalog = (key: DisplayKey) =>
    can('catalog:content') && { ...item(key, displayCatalog[key].name), catalog: key };
  return [
    group(
      'inbox',
      ['待我处理', 'Review desk'],
      [
        news && item('news-review', ['资讯草稿与改稿', 'News drafts']),
        website && position('web-review', ['官网待发布', 'Website drafts'], { focus: 'drafts' }),
        about && aboutLink,
        events && item('event-review', ['赛事待审图文', 'Event revisions']),
      ],
    ),
    group(
      'positions',
      ['官网页面', 'Website pages'],
      [
        website && position('website', ['首页', 'Home'], { group: 'home' }),
        website && position('season', ['赛事', 'Events'], { group: 'event' }),
        website && position('learning', ['了解学堂', 'Academy'], { group: 'learning' }),
        website && position('community', ['社区', 'Community'], { group: 'community' }),
        website && position('hall', ['名人堂', 'Hall of fame'], { group: 'experts' }),
        website && position('shop', ['文创', 'Shop'], { group: 'shop' }),
        website && position('about', ['关于我们', 'About'], { group: 'about' }),
        website && position('education', ['教育与基地', 'Education'], { group: 'education' }),
        website && position('review', ['赛季回顾', 'Season review'], { group: 'review' }),
        website && position('footer', ['页脚', 'Footer'], { group: 'footer' }),
        website && position('all', ['全部位置', 'All positions'], { group: '' }),
        settings && item('hero', ['首页主图', 'Homepage hero']),
        website &&
          position('doors', ['栏目入口', 'Entry cards'], { group: 'home', query: '栏目入口' }),
        website &&
          position('base-photos', ['首页基地图片', 'Home base photos'], {
            group: 'home',
            query: 'home.base',
          }),
        website && position('story', ['联盟故事', 'Milestones'], { focus: 'story' }),
        website && position('partner-event', ['合作赛事', 'Partner event'], { focus: 'partners' }),
      ],
    ),
    group(
      'records',
      ['稿件与资料', 'Content library'],
      [
        news && item('article', ['文章', 'News']),
        events && item('event', ['赛事图文', 'Event copy']),
        product && item('product', ['商品图文', 'Product copy']),
        about && aboutLink,
        catalog('banners'),
        catalog('experts'),
        catalog('leaders'),
        catalog('bases'),
        catalog('about-stats'),
        catalog('partners'),
        can('article:write') &&
          news && {
            ...item('training', ['培训研学与完整文章', 'Activities and all articles']),
            href: '/articles/list',
          },
      ],
    ),
    group(
      'contact',
      ['联系与扫码', 'Contacts & QR'],
      [
        settings && item('contact', ['联系方式', 'Contact details']),
        settings && item('social', ['官方社媒', 'Social profiles']),
        settings && item('service', ['场景客服', 'Service contacts']),
      ],
    ),
  ].filter((g) => g.items.some((x) => !x.href || (g.key === 'records' && x.key === 'page')));
}

export function selectDaily(groups: DeskGroup[], tab: string | null) {
  for (const group of groups) {
    const item = group.items.find((v) => (!v.href || v.key === 'page') && v.key === tab);
    if (item) return { group, item };
  }
  const group = groups[0],
    item = group?.items.find((x) => !x.href) ?? group?.items[0];
  return { group, item };
}

export const homepageSteps: { title: Bilingual; keys: string[]; note: Bilingual }[] = [
  {
    title: ['看台主图', 'Hero'],
    keys: ['hero', 'website'],
    note: ['主图优先，默认背景在未配置或失效时使用', 'Custom hero first, fallback in Home'],
  },
  {
    title: ['焦点轮播', 'Carousel'],
    keys: ['banners'],
    note: ['电脑与手机可分别换图', 'Separate desktop and mobile images'],
  },
  {
    title: ['五个栏目入口', 'Entry cards'],
    keys: ['doors'],
    note: ['标题与图片可改，推荐内容按业务资料生成', 'Editorial labels, live recommendations'],
  },
  {
    title: ['近期赛事', 'Upcoming events'],
    keys: ['event'],
    note: ['标题与详情取自赛事，赛期由赛事岗核准', 'Schedule managed by event staff'],
  },
  {
    title: ['赛季回顾', 'Season review'],
    keys: ['review'],
    note: ['节目与投票按赛季授权', 'Seasonal permissions apply'],
  },
  {
    title: ['最新资讯', 'Latest news'],
    keys: ['article'],
    note: ['发布后的新闻与公告', 'Published news and notices'],
  },
  {
    title: ['实训基地', 'Training base'],
    keys: ['base-photos', 'education', 'bases'],
    note: ['每个位置分别保存', 'Changes apply to the chosen placement'],
  },
  {
    title: ['联盟故事', 'Milestones'],
    keys: ['story'],
    note: ['首页与关于页可独立排序', 'Separate sequences for Home and About'],
  },
  {
    title: ['名人堂', 'Hall of fame'],
    keys: ['experts', 'leaders'],
    note: ['履历和任职各自维护', 'Profiles and roles stay separate'],
  },
  {
    title: ['合作与交流', 'Partners'],
    keys: ['partner-event', 'partners'],
    note: ['推荐赛事与标志分别设置', 'Event and logos are independent'],
  },
];

export function publishedSteps(value?: string) {
  const keys = { review: 'review', news: 'article', education: 'base-photos' };
  const slots = homeOrder(value).map((k) => keys[k]);
  const moves = slots.map((key) => homepageSteps.find((step) => step.keys[0] === key)!);
  let i = 0;
  return homepageSteps.map((step) => (slots.includes(step.keys[0]) ? moves[i++] : step));
}
