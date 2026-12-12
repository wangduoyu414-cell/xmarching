import { TranslationReadiness } from '../content/TranslationReadiness';
import { translationFields, type TranslationKind } from '../content/translation-readiness';
import { Alert, Descriptions } from 'antd';
import { useQuery } from '@tanstack/react-query';
import { useI18n } from '../i18n';
import { useContentLocales } from '../content/content';
import { isRow, label, request, supports, rowsOf, type Row } from './model';
import { translationTargets } from './translationTargets';

export function TranslationCopy({
  type,
  id,
  language,
}: {
  type: string;
  id: string;
  language: string;
}) {
  const { locale, pick } = useI18n(),
    { defaultLocale } = useContentLocales(),
    target = translationTargets[type];
  const route = target ? target.list + '/{' + target.key + '}' : '';
  const q = useQuery({
    queryKey: ['desk', 'translation-copy', type, id, language],
    enabled: !!target && !!id,
    queryFn: async () => {
      if (supports(route, 'get')) return request<Row>('get', route, { keys: { [target.key]: id } });
      const data = await request('get', target.list, { query: { q: id, pageSize: 100 } });
      return rowsOf(data).find((r) => r[target.key] === id) ?? {};
    },
  });
  if (!target || !id) return null;
  if (q.isError) return <Alert type="warning" message={q.error.message} />;
  if (q.data && Object.hasOwn(translationFields, type))
    return (
      <TranslationReadiness kind={type as TranslationKind} record={q.data} language={language} />
    );
  return (
    <Descriptions
      size="small"
      column={1}
      title={pick(['原文与当前译文', 'Source and current translation'])}
      items={Object.entries(q.data ?? {})
        .filter(
          ([, v]) =>
            isRow(v) && (typeof v[language] === 'string' || typeof v[defaultLocale] === 'string'),
        )
        .map(([k, v]) => {
          const fields = v as Record<string, string>;
          return {
            key: k,
            label: label(k, locale),
            children: (
              <div>
                <p>
                  {defaultLocale} · {fields[defaultLocale] ?? '—'}
                </p>
                <p>
                  {language} · {fields[language] ?? '—'}
                </p>
              </div>
            ),
          };
        })}
    />
  );
}
