import { useDailyLeave } from '../content/useDailyLeave';
import { useContentLocales } from '../content/content';
import { useRef, useState, type PointerEvent } from 'react';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import {
  Alert,
  App,
  Button,
  Card,
  Col,
  Empty,
  Form,
  Input,
  InputNumber,
  Row,
  Select,
  Skeleton,
  Space,
  Typography,
  Upload,
  theme,
} from 'antd';
import type { Schemas } from '@xmarching/api-types';
import { call, client } from '../api';
import { useAuth } from '../auth';
import { useI18n } from '../i18n';
import { useApiErrorHandler } from '../errors';
import { uploadFile } from '../content/content';

type Hero = Schemas['HomeHeroSettingDto'];
type Section = Hero['performers'][number]['section'];
type Lens = keyof Hero['lenses'];
const path = { key: 'homeHero' };
const read = () => call(() => client.GET('/api/admin/v1/settings/{key}', { params: { path } }));

export function HomeHeroPage() {
  const { pick } = useI18n(),
    { can } = useAuth(),
    { message, modal } = App.useApp();
  const { token } = theme.useToken(),
    cache = useQueryClient(),
    error = useApiErrorHandler();
  const q = useQuery({ queryKey: ['homeHero'], queryFn: read });
  const { locales, defaultLocale } = useContentLocales();
  const [selectedLang, selectLang] = useState(''),
    [advanced, toggleAdvanced] = useState(false);
  const locale = locales.some((l) => l.code === selectedLang) ? selectedLang : defaultLocale;
  const [draft, setDraft] = useState<Hero>(),
    [version, setVersion] = useState(0);
  const [imageUrl, setImageUrl] = useState<string>(),
    [busy, setBusy] = useState(false);
  const [selected, select] = useState<number>(),
    [section, setSection] = useState<Section>('d');
  const [lens, setLens] = useState<Lens>('all');
  const [mode, setMode] = useState<'performer' | 'lens' | 'mark'>('performer');
  const [removed, setRemoved] = useState<Hero['performers'][number]>();
  const canvas = useRef<HTMLDivElement>(null),
    dragging = useRef<number | undefined>(undefined);
  const stored = q.data?.value as Hero | undefined;
  const value = draft ?? stored;
  const changed = !!draft && JSON.stringify(stored) !== JSON.stringify(draft);
  const leave = useDailyLeave(changed, busy);
  const url = draft
    ? imageUrl
    : stored?.imageFileId
      ? q.data?.imageUrls?.[stored.imageFileId]
      : undefined;
  const editable = (can('setting:write') || can('setting:content')) && !!draft && !busy;
  const sections = {
    d: pick(['打击乐', 'Drums']),
    b: pick(['铜管', 'Brass']),
    g: pick(['旗舞', 'Guard']),
  };
  const lenses = {
    all: pick(['全队', 'All']),
    drums: sections.d,
    brass: sections.b,
    guard: sections.g,
  };
  const update = (patch: Partial<Hero>) => setDraft((v) => (v ? { ...v, ...patch } : v));
  const updateLens = (patch: Partial<Hero['lenses']['all']>) => {
    if (draft) update({ lenses: { ...draft.lenses, [lens]: { ...draft.lenses[lens], ...patch } } });
  };
  const position = (event: PointerEvent) => {
    const box = canvas.current!.getBoundingClientRect();
    return {
      x: Math.round(
        Math.max(
          0,
          Math.min(value!.width, ((event.clientX - box.left) / box.width) * value!.width),
        ),
      ),
      y: Math.round(
        Math.max(
          0,
          Math.min(value!.height, ((event.clientY - box.top) / box.height) * value!.height),
        ),
      ),
    };
  };
  const movePoint = (index: number, patch: Partial<Hero['performers'][number]>) => {
    if (draft)
      update({
        performers: draft.performers.map((p, i) => (i === index ? { ...p, ...patch } : p)),
      });
  };
  const begin = () => {
    if (!q.data || !stored) return;
    toggleAdvanced(false);
    setDraft(structuredClone(stored));
    setVersion(q.data.version);
    setImageUrl(stored.imageFileId ? q.data.imageUrls?.[stored.imageFileId] : undefined);
    select(undefined);
    setRemoved(undefined);
  };
  const save = async () => {
    if (!draft) return;
    setBusy(true);
    try {
      await call(() =>
        client.PUT('/api/admin/v1/settings/{key}', {
          params: { path },
          body: { version, value: draft },
        }),
      );
      await cache.invalidateQueries({ queryKey: ['homeHero'] });
      setDraft(undefined);
      message.success(pick(['主图配置已保存', 'Hero settings saved']));
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };
  const doUpload = async (file: File) => {
    setBusy(true);
    try {
      const uploaded = await uploadFile(file, 'CONTENT_IMAGE');
      if (!uploaded.width || !uploaded.height)
        throw new Error(pick(['图片缺少尺寸', 'Image dimensions are missing']));
      const center = {
        x: uploaded.width / 2,
        y: uploaded.height / 2,
        scale: 1,
        markX: uploaded.width / 2,
        markY: uploaded.height / 2,
      };
      update({
        imageFileId: uploaded.id,
        width: uploaded.width,
        height: uploaded.height,
        performers: [],
        lenses: {
          all: { ...center },
          drums: { ...center },
          brass: { ...center },
          guard: { ...center },
        },
      });
      toggleAdvanced(true);
      setImageUrl(uploaded.url ?? undefined);
      select(undefined);
      setRemoved(undefined);
    } catch (e) {
      error(e);
    } finally {
      setBusy(false);
    }
  };
  const upload = async (file: File) => {
    if (draft && draft.performers.length > 0) {
      modal.confirm({
        title: pick(['替换主图将清空现有标定坐标', 'Replacing image will clear existing markers']),
        content: pick([
          `当前已标定 ${draft.performers.length} 个乐手点位与镜头焦点，替换主图后会全部重置，是否继续？`,
          `This will clear ${draft.performers.length} calibrated performer markers and lens targets. Continue?`,
        ]),
        okText: pick(['确认替换', 'Replace']),
        cancelText: pick(['取消', 'Cancel']),
        onOk: () => doUpload(file),
      });
      return false;
    }
    await doUpload(file);
    return false;
  };
  if (q.isPending) return <Skeleton active />;
  if (q.isError)
    return (
      <Alert
        type="error"
        message={q.error.message}
        action={<Button onClick={() => q.refetch()}>{pick(['重试', 'Retry'])}</Button>}
      />
    );
  if (!value) return <Empty />;
  const activeLens = value.lenses[lens];
  const floor = (1 - activeLens.scale) * 100;
  const tx = Math.max(
    floor,
    Math.min(0, 50 - ((activeLens.scale * activeLens.x) / value.width) * 100),
  );
  const ty = Math.max(
    floor,
    Math.min(0, 50 - ((activeLens.scale * activeLens.y) / value.height) * 100),
  );
  const color = (s: Section) =>
    s === 'd' ? token.colorError : s === 'b' ? token.colorWarning : token.colorInfo;
  return (
    <Card
      title={pick(['首页主图标定', 'Homepage hero calibration'])}
      extra={
        (can('setting:write') || can('setting:content')) &&
        !draft && <Button onClick={begin}>{pick(['编辑主图', 'Edit hero'])}</Button>
      }
    >
      <Space direction="vertical" size="middle" style={{ width: '100%' }}>
        <Typography.Paragraph type="secondary">
          {pick([
            '换图后重新标定。选择操作后在图上点选；队员点可拖动，也可用方向键或下方数字调整。未配置主图时，优先使用官网图文的看台默认背景，再回退到内置插画。',
            'Recalibrate after replacing the image. Click to add points; drag performers or use arrow keys and numeric fields. Without an image, the website uses its built-in illustration.',
          ])}
        </Typography.Paragraph>
        {draft && (
          <Space wrap>
            <Upload
              showUploadList={false}
              accept="image/png,image/jpeg,image/webp"
              beforeUpload={upload}
              disabled={busy}
            >
              <Button loading={busy}>{pick(['上传主图', 'Upload illustration'])}</Button>
            </Upload>
            <Button disabled={busy} onClick={() => update({ imageFileId: null })}>
              {pick(['改用备用背景', 'Use fallback background'])}
            </Button>
          </Space>
        )}
        {value.imageFileId && url && (
          <Button onClick={() => toggleAdvanced(!advanced)} aria-expanded={advanced}>
            {advanced
              ? pick(['收起标定', 'Hide calibration'])
              : pick(['人物与镜头标定', 'Calibrate performers and cameras'])}
          </Button>
        )}
        {value.imageFileId && url && !advanced ? (
          <img
            src={url}
            alt={value.caption[locale] || pick(['当前主图', 'Current image'])}
            style={{ width: '100%', maxHeight: 420, objectFit: 'contain' }}
          />
        ) : value.imageFileId && url ? (
          <Row gutter={[token.marginLG, token.marginLG]}>
            <Col xs={24} lg={15}>
              <Space wrap style={{ marginBottom: token.marginSM }}>
                <Select
                  aria-label={pick(['标定操作', 'Calibration mode'])}
                  value={mode}
                  onChange={setMode}
                  options={[
                    { value: 'performer', label: pick(['标出队员', 'Add performer']) },
                    { value: 'lens', label: pick(['设置镜头中心', 'Set lens center']) },
                    { value: 'mark', label: pick(['设置准星', 'Set crosshair']) },
                  ]}
                />
                <Select
                  aria-label={pick(['新增队员声部', 'New performer section'])}
                  value={section}
                  onChange={setSection}
                  options={Object.entries(sections).map(([value, label]) => ({ value, label }))}
                />
              </Space>
              <div
                ref={canvas}
                aria-label={pick(['主图标定画布', 'Hero calibration canvas'])}
                style={{
                  position: 'relative',
                  aspectRatio: `${value.width}/${value.height}`,
                  touchAction: 'none',
                  cursor: editable ? 'crosshair' : 'default',
                }}
                onPointerDown={(event) => {
                  if (!editable) return;
                  const point = position(event);
                  if (mode === 'lens') updateLens(point);
                  else if (mode === 'mark') updateLens({ markX: point.x, markY: point.y });
                  else if (draft.performers.length < 500) {
                    select(draft.performers.length);
                    update({ performers: [...draft.performers, { ...point, section }] });
                  }
                }}
              >
                <img
                  src={url}
                  alt={pick(['待标定主图', 'Illustration for calibration'])}
                  draggable={false}
                  style={{ width: '100%', height: '100%', display: 'block' }}
                />
                {value.performers.map((p, index) => (
                  <button
                    key={index}
                    type="button"
                    aria-label={`${sections[p.section]} ${index + 1}`}
                    aria-pressed={selected === index}
                    disabled={!editable}
                    style={{
                      position: 'absolute',
                      left: `${(p.x / value.width) * 100}%`,
                      top: `${(p.y / value.height) * 100}%`,
                      transform: 'translate(-50%, -50%)',
                      width: token.controlHeightSM,
                      height: token.controlHeightSM,
                      borderRadius: '50%',
                      border: 0,
                      background: color(p.section),
                      color: token.colorBgContainer,
                      outline:
                        selected === index
                          ? `${token.lineWidthBold}px solid ${token.colorText}`
                          : undefined,
                      cursor: 'grab',
                      touchAction: 'none',
                    }}
                    onPointerDown={(event) => {
                      event.stopPropagation();
                      select(index);
                      dragging.current = index;
                      event.currentTarget.setPointerCapture(event.pointerId);
                    }}
                    onPointerMove={(event) => {
                      if (dragging.current === index && editable) movePoint(index, position(event));
                    }}
                    onPointerUp={() => {
                      dragging.current = undefined;
                    }}
                    onLostPointerCapture={() => {
                      dragging.current = undefined;
                    }}
                    onKeyDown={(event) => {
                      const step = event.shiftKey ? 10 : 1;
                      const delta = {
                        ArrowLeft: [-step, 0],
                        ArrowRight: [step, 0],
                        ArrowUp: [0, -step],
                        ArrowDown: [0, step],
                      }[event.key];
                      if (delta) {
                        event.preventDefault();
                        movePoint(index, {
                          x: Math.max(0, Math.min(value.width, p.x + delta[0])),
                          y: Math.max(0, Math.min(value.height, p.y + delta[1])),
                        });
                      }
                    }}
                  >
                    {index + 1}
                  </button>
                ))}
                <span
                  aria-hidden
                  style={{
                    position: 'absolute',
                    left: `${(activeLens.x / value.width) * 100}%`,
                    top: `${(activeLens.y / value.height) * 100}%`,
                    transform: 'translate(-50%, -50%)',
                    color: token.colorText,
                    background: token.colorBgContainer,
                    pointerEvents: 'none',
                  }}
                >
                  ⊕
                </span>
              </div>
              {selected !== undefined && value.performers[selected] && (
                <Space wrap style={{ marginTop: token.marginSM }}>
                  <Typography.Text>
                    {pick(['队员', 'Performer'])} {selected + 1}
                  </Typography.Text>
                  <Select
                    aria-label={pick(['所选队员声部', 'Selected performer section'])}
                    disabled={!editable}
                    value={value.performers[selected].section}
                    onChange={(section) => movePoint(selected, { section })}
                    options={Object.entries(sections).map(([value, label]) => ({ value, label }))}
                  />
                  {(['x', 'y'] as const).map((axis) => (
                    <InputNumber
                      key={axis}
                      aria-label={`Performer ${axis}`}
                      disabled={!editable}
                      value={value.performers[selected][axis]}
                      min={0}
                      max={axis === 'x' ? value.width : value.height}
                      onChange={(n) => {
                        if (n !== null) movePoint(selected, { [axis]: n });
                      }}
                    />
                  ))}
                  <Button
                    disabled={!editable}
                    onClick={() => {
                      setRemoved(value.performers[selected]);
                      update({ performers: value.performers.filter((_, i) => i !== selected) });
                      select(undefined);
                    }}
                  >
                    {pick(['移除队员', 'Remove performer'])}
                  </Button>
                </Space>
              )}
              {removed && (
                <Button
                  type="link"
                  disabled={!editable}
                  onClick={() => {
                    update({ performers: [...value.performers, removed] });
                    setRemoved(undefined);
                  }}
                >
                  {pick(['撤销移除', 'Undo removal'])}
                </Button>
              )}
            </Col>
            <Col xs={24} lg={9}>
              <Form layout="vertical" disabled={!editable}>
                <Form.Item label={pick(['镜头', 'Lens'])}>
                  <Select
                    disabled={false}
                    value={lens}
                    onChange={setLens}
                    options={Object.entries(lenses).map(([value, label]) => ({ value, label }))}
                  />
                </Form.Item>
                <Form.Item label={pick(['放大倍数', 'Zoom'])}>
                  <InputNumber
                    min={1}
                    max={8}
                    step={0.1}
                    value={activeLens.scale}
                    onChange={(scale) => {
                      if (scale !== null) updateLens({ scale });
                    }}
                  />
                </Form.Item>
                <Form.Item label={pick(['镜头中心 X / Y', 'Lens center X / Y'])}>
                  <Space>
                    {(['x', 'y'] as const).map((axis) => (
                      <InputNumber
                        key={axis}
                        aria-label={`Lens ${axis}`}
                        min={0}
                        max={axis === 'x' ? value.width : value.height}
                        value={activeLens[axis]}
                        onChange={(n) => {
                          if (n !== null) updateLens({ [axis]: n });
                        }}
                      />
                    ))}
                  </Space>
                </Form.Item>
                <Form.Item label={pick(['准星 X / Y', 'Crosshair X / Y'])}>
                  <Space>
                    {(['markX', 'markY'] as const).map((axis) => (
                      <InputNumber
                        key={axis}
                        aria-label={axis}
                        min={0}
                        max={axis === 'markX' ? value.width : value.height}
                        value={activeLens[axis]}
                        onChange={(n) => {
                          if (n !== null) updateLens({ [axis]: n });
                        }}
                      />
                    ))}
                  </Space>
                </Form.Item>
              </Form>
              <Typography.Paragraph>{pick(['镜头预览', 'Lens preview'])}</Typography.Paragraph>
              <div
                style={{
                  position: 'relative',
                  overflow: 'hidden',
                  aspectRatio: `${value.width}/${value.height}`,
                  background: token.colorFillAlter,
                }}
              >
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    transformOrigin: 'top left',
                    transform: `translate(${tx}%, ${ty}%) scale(${activeLens.scale})`,
                  }}
                >
                  <img
                    src={url}
                    alt={pick(['镜头实时预览', 'Live lens preview'])}
                    style={{ width: '100%', height: '100%' }}
                  />
                  <span
                    style={{
                      position: 'absolute',
                      left: `${(activeLens.markX / value.width) * 100}%`,
                      top: `${(activeLens.markY / value.height) * 100}%`,
                      transform: 'translate(-50%, -50%)',
                      color: token.colorText,
                      background: token.colorBgContainer,
                    }}
                  >
                    ＋
                  </span>
                </div>
              </div>
              <Typography.Text type="secondary">
                {value.width} × {value.height} · {value.performers.length}{' '}
                {pick(['个队员点', 'performers'])}
              </Typography.Text>
            </Col>
          </Row>
        ) : (
          <Empty
            description={pick(['使用官网备用背景或内置插画', 'Using the built-in illustration'])}
          />
        )}
        <Form layout="vertical">
          <Select
            aria-label={pick(['内容语言', 'Language'])}
            style={{ minWidth: 160, marginBottom: 10 }}
            value={locale}
            onChange={selectLang}
            options={locales.map((l) => ({ value: l.code, label: l.name }))}
          />
          <Form.Item label={pick(['画面说明（当前语言）', 'Caption (current language)'])}>
            <Input
              maxLength={500}
              disabled={!editable}
              value={value.caption[locale] ?? ''}
              onChange={(e) => update({ caption: { ...value.caption, [locale]: e.target.value } })}
            />
          </Form.Item>
        </Form>
        {draft && (
          <Space>
            <Button
              type="primary"
              loading={busy}
              disabled={!changed || !locales.length}
              onClick={() =>
                modal.confirm({
                  title: pick([
                    '确认更新官网主图与标定？',
                    'Update the live image and calibration?',
                  ]),
                  content: pick([
                    '当前图片、队员坐标和镜头将一起生效。',
                    'The image, performers and camera positions change together.',
                  ]),
                  onOk: save,
                })
              }
            >
              {pick(['核对并更新主图', 'Save hero settings'])}
            </Button>
            <Button disabled={busy} onClick={() => leave(() => setDraft(undefined))}>
              {pick(['放弃修改', 'Discard changes'])}
            </Button>
          </Space>
        )}
      </Space>
    </Card>
  );
}
