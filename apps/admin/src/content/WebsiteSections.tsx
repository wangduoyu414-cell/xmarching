import { Alert, Button, Input, Popconfirm, Select, Space } from 'antd';
import { useI18n } from '../i18n';
import { webUrl } from '../config';
import { storyBytes, storyLimitBytes, type Field, type Value } from './website-fields';

type Nodes = NonNullable<Value['nodes']>;

export function StoryEditor({
  nodes,
  change,
  disabled,
}: {
  nodes: Nodes;
  change: (nodes: Nodes) => void;
  disabled: boolean;
}) {
  const { pick } = useI18n();
  const bytes = storyBytes(nodes);
  const move = (index: number, offset: number) => {
    const next = [...nodes];
    next.splice(index + offset, 0, ...next.splice(index, 1));
    change(next);
  };
  return (
    <>
      <div role="status">
        {pick(['故事节点', 'Story nodes'])} {nodes.length} / 30 · {Math.ceil(bytes / 1024)} /{' '}
        {storyLimitBytes / 1024} KiB
      </div>
      {nodes.map((node, index) => {
        const edit = (patch: Partial<Nodes[number]>) =>
          change(nodes.map((n, i) => (i === index ? { ...n, ...patch } : n)));
        return (
          <div className="wc-revision" key={index}>
            <div className="wc-overview">
              <strong>
                {pick(['节点', 'Node'])} {index + 1}
              </strong>
              <Space wrap>
                <Button disabled={disabled || !index} onClick={() => move(index, -1)}>
                  {pick(['上移', 'Move up'])}
                </Button>
                <Button
                  disabled={disabled || index === nodes.length - 1}
                  onClick={() => move(index, 1)}
                >
                  {pick(['下移', 'Move down'])}
                </Button>
                <Popconfirm
                  title={pick(['从列表移除此节点？', 'Remove this node?'])}
                  onConfirm={() => change(nodes.filter((_, i) => i !== index))}
                >
                  <Button danger disabled={disabled || nodes.length === 1}>
                    {pick(['移除', 'Remove'])}
                  </Button>
                </Popconfirm>
              </Space>
            </div>
            <label>
              {pick(['年份（留空显示关系网图形）', 'Year (blank for the network symbol)'])}
              <Input
                inputMode="numeric"
                maxLength={4}
                value={node.year}
                status={node.year && !/^\d{4}$/.test(node.year) ? 'error' : undefined}
                onChange={(e) => edit({ year: e.target.value })}
              />
            </label>
            <label>
              {pick(['标题', 'Title'])}
              <Input
                maxLength={160}
                value={node.title}
                onChange={(e) => edit({ title: e.target.value })}
              />
            </label>
            <label>
              {pick(['正文', 'Text'])}
              <Input.TextArea
                autoSize={{ minRows: 2, maxRows: 8 }}
                maxLength={1200}
                value={node.text}
                onChange={(e) => edit({ text: e.target.value })}
              />
            </label>
          </div>
        );
      })}
      <Button
        disabled={disabled || nodes.length >= 30}
        onClick={() => change([...nodes, { year: '', title: '', text: '' }])}
      >
        {pick(['新增节点', 'Add node'])}
      </Button>
    </>
  );
}

export function EventEditor({
  field,
  eventId,
  locale,
  disabled,
  change,
}: {
  field: Field;
  eventId?: string;
  locale: string;
  disabled: boolean;
  change: (id: string) => void;
}) {
  const { pick } = useI18n();
  const current = field.events?.find((e) => e.id === eventId);
  return (
    <>
      <Select
        style={{ width: '100%' }}
        aria-label={pick(['关联赛事', 'Linked event'])}
        disabled={disabled || !field.events?.length}
        showSearch
        optionFilterProp="label"
        value={current?.id}
        placeholder={
          eventId
            ? pick(['选择公开赛事', 'Select a public event'])
            : pick([
                '默认 · 仅当季或近期的津宝 2026',
                'Default · Jinbao 2026 only when current or upcoming',
              ])
        }
        onChange={change}
        options={field.events?.map((e) => ({ value: e.id, label: e.name + ' · ' + e.slug }))}
      />
      {current && (
        <a href={webUrl(locale, '/events/' + current.slug)} target="_blank" rel="noreferrer">
          {pick(['查看关联赛事 ↗', 'View linked event ↗'])}
        </a>
      )}
    </>
  );
}

export function SectionPreview({
  field,
  value,
  compact,
}: {
  field: Field;
  value: Value;
  compact: boolean;
}) {
  const { pick } = useI18n();
  if (value.nodes)
    return compact ? (
      <div className="wc-copy">{value.nodes.map((n) => n.year || n.title).join(' · ')}</div>
    ) : (
      <div className="wc-copy wc-story-preview" tabIndex={0}>
        {value.nodes.map((n, i) => (
          <div key={i}>
            <strong>
              {n.year} {n.title}
            </strong>
            <div>{n.text}</div>
          </div>
        ))}
      </div>
    );
  if (value.reset)
    return (
      <div className="wc-copy">
        {pick([
          '默认 · 仅当津宝 2026 出现在当季或近期赛事中时显示。',
          'Default · Jinbao 2026 is shown only when listed in the current season or upcoming events.',
        ])}
      </div>
    );
  const event = field.events?.find((e) => e.id === value.eventId);
  const jinbao = value.eventId === field.original;
  return (
    <div className="wc-copy">
      {pick(['指定赛事 · ', 'Selected event · '])}
      {event?.name || (jinbao ? pick(['津宝 2026', 'Jinbao 2026']) : value.eventId)}
      {!compact && event && <div>{event.slug}</div>}
      {field.events && !event && (
        <Alert
          type="warning"
          message={
            jinbao
              ? pick([
                  '津宝赛事不可用，仅展示合作伙伴。',
                  'Jinbao unavailable. Only partners are shown.',
                ])
              : pick([
                  '赛事不可用，官网仅在当季或近期赛事中查找津宝 2026。',
                  'Event unavailable. The website will look for Jinbao 2026 in the current season and upcoming events.',
                ])
          }
        />
      )}
    </div>
  );
}
