import { ExpertProfile } from '../experts/ExpertProfile';
import { EventView } from '../season/EventView';
import { RichContent } from '../RichContent';
import type {
  BaseDetail,
  EventDetail,
  ExpertDetail,
  ProductDetail,
  TeamDetail,
  WorkDetail,
} from '@/lib/types';

export type ProfileDraft =
  BaseDetail | EventDetail | ExpertDetail | ProductDetail | TeamDetail | WorkDetail;
export function DraftProfile({ type, data }: { type: string; data: ProfileDraft }) {
  if (type === 'event') return <EventView event={data as EventDetail} />;
  if (type === 'expert')
    return (
      <div className="container-content py-12">
        <ExpertProfile expert={data as ExpertDetail} headingLevel="h1" />
      </div>
    );
  let title: string, body: string, photos: { url: string; alt: string }[];
  if (type === 'base') {
    const base = data as BaseDetail;
    title = base.name;
    body = base.content;
    photos = base.cover ? [base.cover, ...base.gallery] : base.gallery;
  } else if (type === 'product') {
    const product = data as ProductDetail;
    title = product.name;
    body = product.description;
    photos = product.images;
  } else if (type === 'team') {
    const team = data as TeamDetail;
    title = team.name;
    body = team.intro;
    photos = team.logo ? [team.logo] : [];
  } else {
    const work = data as WorkDetail;
    title = work.title;
    body = work.description;
    photos = work.cover ? [work.cover] : [];
  }
  return (
    <article className="container-content py-12">
      <h1 className="font-serif text-3xl text-navy">{title}</h1>
      {photos.length > 0 && (
        <div className="my-6 flex flex-wrap gap-3">
          {photos.map((p, i) => (
            /* eslint-disable-next-line @next/next/no-img-element -- Asset comes from the draft preview */
            <img
              key={i}
              src={p.url}
              alt={p.alt ?? ''}
              className="max-h-72 max-w-full object-contain"
            />
          ))}
        </div>
      )}
      <RichContent html={body ?? ''} />
    </article>
  );
}
