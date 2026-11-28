import type { Metadata } from 'next';
import { CalendarDays, ChevronRight, ClipboardList, Star } from 'lucide-react';
import { AppBar } from '@/components/AppBar';
import { siteHref } from '@/lib/session';

export const metadata: Metadata = { title: '赛事' };

const LINKS = [
  {
    href: siteHref('/season'),
    icon: CalendarDays,
    title: '本季赛事',
    body: '联盟参与的赛事和全球收录的赛事',
  },
  {
    href: siteHref('/me/registrations'),
    icon: ClipboardList,
    title: '我的报名',
    body: '赛事报名、培训和研学报名',
  },
  {
    href: siteHref('/me/following'),
    icon: Star,
    title: '关注的赛事',
    body: '开报名、改日程时提醒你',
  },
];

/** 学堂的“赛事”格（09 §4.6）：赛事页都在官网，这里给出入口；乐团报名和赛季清单随 WP3.1 接入 */
export default function EventsPage() {
  return (
    <main>
      <AppBar title="赛事" />
      <ul className="space-y-3 px-4 pt-4">
        {LINKS.map((link) => (
          <li key={link.href}>
            <a href={link.href} className="card-flat flex items-center gap-3 px-4 py-4">
              <link.icon aria-hidden="true" className="size-6 shrink-0 text-navy" />
              <span className="min-w-0 flex-1">
                <span className="block font-semibold">{link.title}</span>
                <span className="block text-sm text-muted">{link.body}</span>
              </span>
              <ChevronRight aria-hidden="true" className="size-5 text-faint" />
            </a>
          </li>
        ))}
      </ul>
    </main>
  );
}
