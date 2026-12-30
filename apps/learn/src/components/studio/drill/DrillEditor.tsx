'use client';

import { useQuery, useQueryClient } from '@tanstack/react-query';
import { useConfirm } from '@xmarching/community-ui';
import {
  STAGE_ROLES,
  CsvFormatError,
  csvToTimeline,
  parseTimelineV1,
  timelineToCsv,
  type TimelineV1,
} from '@xmarching/timeline';
import { clsx } from 'clsx';
import { CircleCheck, FilePlus2 } from 'lucide-react';
import dynamic from 'next/dynamic';
import Link from 'next/link';
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
  type PointerEvent as ReactPointerEvent,
} from 'react';
import { AppBar } from '@/components/AppBar';
import { ErrorState, LoginCard, Skeleton } from '@/components/States';
import { api, call, errorText, idempotencyKey } from '@/lib/client';
import { ITEM_STATUS } from '@/lib/market';
import { sectionLabel } from '@/lib/learn';
import { uploadMedia } from '@/lib/homework';
import { useMe } from '@/lib/session';
import {
  canPublishTimeline,
  TIMELINE_FILE_MAX_BYTES,
  timelineFileName,
  timelineFileText,
  timelineSaveError,
} from '@/lib/timeline-file';
import {
  addPerformer,
  addSet,
  buildWorkPatch,
  clampToField,
  clientToField,
  deletePerformer,
  deleteSet,
  getField,
  getSets,
  isEditableWorkStatus,
  MAX_WORK_FILES,
  movePerformers,
  moveSet,
  sampleDrillTimeline,
  sectionColor,
  segmentBeats,
  setPerformerSection,
  setPosition,
  snapPoint,
  snapValue,
  viewBounds,
  withSegmentBeats,
  SNAP_STEPS,
  type Point,
  type RawTimeline,
  type SnapMode,
} from './drill-model';
import { RevisionPanel } from './RevisionPanel';
import { DrillWarnings } from './DrillWarnings';
import { PersonalCueSheet } from './PersonalCueSheet';
import { TeachingMappingPanel } from './TeachingMappingPanel';
import { drillWarnings } from './drill-warnings';
import { revisionScope } from './drill-revisions';
import { readRevision } from './drill-comparison';

const Timeline3DPlayer = dynamic(
  () => import('@/components/lesson/Timeline3DPlayer').then((m) => m.Timeline3DPlayer),
  { ssr: false, loading: () => <Skeleton rows={2} /> },
);

const STORAGE_PREFIX = 'xm.studio.drill.v1:';
const HISTORY_LIMIT = 100;
const VIEW_PAD = 1.2;
const YARD_M = 0.9144;

function subscribeNarrow(onChange: () => void) {
  const query = window.matchMedia('(max-width: 1023px)');
  query.addEventListener('change', onChange);
  return () => query.removeEventListener('change', onChange);
}

/** 窄屏（手机）不显示 2D 拖动画布，只留预览与数值/按键编辑（总控补充：至少能浏览、能保存） */
function useNarrowScreen(): boolean {
  return useSyncExternalStore(
    subscribeNarrow,
    () => window.matchMedia('(max-width: 1023px)').matches,
    () => false,
  );
}

function parseRaw(raw: RawTimeline): { ok: true; data: TimelineV1 } | { ok: false; error: string } {
  try {
    return { ok: true, data: parseTimelineV1(raw) };
  } catch (error) {
    return { ok: false, error: error instanceof Error ? error.message : '时间轴解析失败' };
  }
}

function downloadText(fileName: string, text: string, type: string): void {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const link = document.createElement('a');
  link.href = url;
  link.download = fileName;
  link.click();
  URL.revokeObjectURL(url);
}

function fileBaseName(raw: RawTimeline): string {
  const lesson = typeof raw.lesson === 'string' && raw.lesson ? raw.lesson : 'formation';
  return lesson.replace(/[\\/:*?"<>|]+/g, '-').slice(0, 60) || 'formation';
}

/**
 * 3D 队形点位编辑器（B8）：左边 2D 俯视场地（看台在下方，网格按米）、右边实时 3D 预览。
 * 拖动点位之外都有键盘（方向键）与数值输入的替代方式；窄屏只显示预览与数值编辑。
 * 权限复用创作中心的判断：登录 + 已有创作者档案才能进。
 */
export function DrillEditor() {
  const { me, loading } = useMe();
  const creators = useQuery({
    queryKey: ['studio-creators', me?.id],
    queryFn: () =>
      call(() => api.GET('/api/v1/studio/creators', { params: { query: { pageSize: 20 } } })),
    enabled: Boolean(me),
  });
  if (loading || (me && creators.isPending)) return <Skeleton />;
  if (!me) return <LoginCard body="登录后才能打开队形编辑器。" />;
  if (creators.isError)
    return (
      <main className="pb-10">
        <AppBar title="队形编辑器" back="/studio" />
        <ErrorState error={creators.error} retry={() => void creators.refetch()} />
      </main>
    );
  const creator = creators.data?.items[0];
  if (!creator)
    return (
      <main className="pb-10">
        <AppBar title="队形编辑器" back="/studio" />
        <section className="px-4 pt-4">
          <div className="card px-4 py-4 text-sm">
            <p className="title text-base">先开通创作者档案</p>
            <p className="mt-1 text-muted">
              队形编辑器在创作中心里使用，要先以个人或机构名义开通创作者档案（审核通过后才能上架作品）。
            </p>
            <Link href="/studio" className="btn btn-navy btn-sm mt-3">
              去创作中心开通
            </Link>
          </div>
        </section>
      </main>
    );
  return <EditorInner key={me.id} userId={me.id} />;
}

interface DragState {
  startField: Point;
  startPositions: Map<string, Point>;
  snapshot: RawTimeline;
  moved: boolean;
}

function EditorInner({ userId }: { userId: string }) {
  const narrow = useNarrowScreen();
  const [workId] = useState(() => {
    const work = new URLSearchParams(window.location.search).get('work');
    return work ? work.slice(0, 64) : 'default';
  });
  const scope = revisionScope(userId, workId);
  const storageKey = 'xm.studio.drill.v2:' + scope;
  // v1 未记录账号。保留原键，只在作者手动确认后载入一份副本。
  const oldKey = STORAGE_PREFIX + workId;
  const confirm = useConfirm();
  const [hasLegacy, setHasLegacy] = useState(() => {
    try {
      return localStorage.getItem(oldKey) !== null;
    } catch {
      return false;
    }
  });
  const [hadDraft] = useState(() => {
    try {
      return localStorage.getItem(storageKey) !== null;
    } catch {
      return false;
    }
  });
  const [raw, setRaw] = useState<RawTimeline>(() => {
    try {
      const saved = localStorage.getItem(storageKey);
      if (saved) {
        const parsed: unknown = JSON.parse(saved);
        if (parsed && typeof parsed === 'object' && !Array.isArray(parsed))
          return parsed as RawTimeline;
      }
    } catch {
      // 草稿坏了就从示例开始，不挡编辑
    }
    return sampleDrillTimeline();
  });
  const [past, setPast] = useState<RawTimeline[]>([]);
  const [future, setFuture] = useState<RawTimeline[]>([]);
  const [setIndex, setSetIndex] = useState(0);
  const [selected, setSelected] = useState<string[]>([]);
  const [focused, setFocused] = useState<string | null>(null);
  const [snapMode, setSnapMode] = useState<SnapMode>('half');
  const [showYards, setShowYards] = useState(false);
  const [box, setBox] = useState<{ a: Point; b: Point } | null>(null);
  const [notice, setNotice] = useState('');
  const [savedAt, setSavedAt] = useState<Date | null>(null);
  const [draftError, setDraftError] = useState(false);
  const [lookingAt, setLookingAt] = useState(false);
  const [previewRaw, setPreviewRaw] = useState<RawTimeline>(raw);
  // 存为作品文件（B7-F 同一条路）：标题、进度；同一内容只传一次
  const [saveTitle, setSaveTitle] = useState(() =>
    typeof raw.lesson === 'string' ? raw.lesson : '',
  );
  const [saveProgress, setSaveProgress] = useState<number | null>(null);
  const [saveFailure, setSaveFailure] = useState<{ text: string; message: string } | null>(null);
  const [uploaded, setUploaded] = useState<ReadonlyMap<string, { id: string; name: string }>>(
    () => new Map(),
  );
  const [attaching, setAttaching] = useState(false);
  const [loadWorkBusy, setLoadWorkBusy] = useState(false);
  const svgRef = useRef<SVGSVGElement | null>(null);
  const positionRef = useRef<HTMLDivElement | null>(null);
  const setBarRef = useRef<HTMLDivElement | null>(null);
  const dragRef = useRef<DragState | null>(null);
  const boxRef = useRef<{ start: Point; additive: boolean } | null>(null);
  const dragSetRef = useRef<number | null>(null);
  const queryClient = useQueryClient();
  // 带 ?work=<作品 id> 时先读作品：标题写进页头，存文件直接 PATCH 挂到这件作品上
  const workItemId = workId === 'default' ? null : workId;
  const workQuery = useQuery({
    queryKey: ['studio-item', workId, userId],
    queryFn: () =>
      call(() => api.GET('/api/v1/studio/items/{id}', { params: { path: { id: workId } } })),
    enabled: workItemId !== null,
  });
  const workItem = workQuery.data ?? null;
  const workEditable = workItem ? isEditableWorkStatus(workItem.status) : false;
  const localVersions =
    (!workItemId || (workQuery.isSuccess && workEditable)) && canPublishTimeline(raw);

  const sets = useMemo(() => getSets(raw), [raw]);
  const beats = useMemo(() => segmentBeats(raw), [raw]);
  const field = useMemo(() => getField(raw), [raw]);
  const parsed = useMemo(() => parseRaw(raw), [raw]);
  const previewParsed = useMemo(() => parseRaw(previewRaw), [previewRaw]);
  const warnings = useMemo(() => (parsed.ok ? drillWarnings(parsed.data) : []), [parsed]);
  const performers = useMemo(() => (parsed.ok ? parsed.data.performers : []), [parsed]);
  const currentIndex = Math.min(setIndex, Math.max(0, sets.length - 1));
  const currentSet = sets[currentIndex];
  const sections = useMemo(() => [...new Set(performers.map((p) => p.section))], [performers]);
  const warnedIds = useMemo(() => {
    const ids = new Set<string>();
    for (const w of warnings) {
      if (w.kind === 'collision') {
        ids.add(w.a);
        ids.add(w.b);
      } else ids.add(w.performerId);
    }
    return ids;
  }, [warnings]);

  const commit = useCallback(
    (next: RawTimeline) => {
      setPast((prev) => [...prev.slice(-(HISTORY_LIMIT - 1)), raw]);
      setFuture([]);
      setRaw(next);
    },
    [raw],
  );
  const undo = useCallback(() => {
    if (past.length === 0) return;
    const prev = past.at(-1)!;
    setPast((p) => p.slice(0, -1));
    setFuture((f) => [raw, ...f].slice(0, HISTORY_LIMIT));
    setRaw(prev);
  }, [past, raw]);
  const redo = useCallback(() => {
    if (future.length === 0) return;
    const next = future[0]!;
    setFuture((f) => f.slice(1));
    setPast((p) => [...p, raw]);
    setRaw(next);
  }, [future, raw]);

  // 本机草稿自动保存（带作品 id），不往服务器写
  useEffect(() => {
    const timer = setTimeout(() => {
      try {
        localStorage.setItem(storageKey, JSON.stringify(raw));
        setSavedAt(new Date());
        setDraftError(false);
      } catch {
        setDraftError(true);
      }
    }, 600);
    return () => clearTimeout(timer);
  }, [raw, storageKey]);

  const locate = (setId?: string, performerId?: string, comparison = false) => {
    const index = sets.findIndex((set) => set.id === setId);
    if (index >= 0) setSetIndex(index);
    setSelected(performerId ? [performerId] : []);
    setFocused(performerId ?? null);
    setLookingAt(comparison);
    requestAnimationFrame(() => {
      const target = performerId ? positionRef.current : setBarRef.current;
      (target ?? setBarRef.current)?.scrollIntoView({ block: 'center' });
    });
  };

  async function recoverLegacy() {
    if (!localVersions || !hasLegacy) return;
    if (
      !(await confirm({
        title: '确认是自己在此设备上留下的旧稿？',
        body: '旧版没有记录账号，无法自动核实作者。仅可恢复你自己的草稿。恢复后副本将自动保存在当前账号下，旧稿保留。当前编辑可撤销。',
        confirmText: '确认本人旧稿并恢复',
      }))
    )
      return;
    try {
      const text = localStorage.getItem(oldKey);
      if (!text) throw new Error('本机已找不到旧稿。');
      const restored = await readRevision(new Blob([text], { type: 'application/json' }));
      commit(restored.raw);
      setSetIndex(0);
      setSelected([]);
      setFocused(null);
      setHasLegacy(false);
      setNotice('已恢复旧稿副本，可以撤销。');
    } catch (error) {
      setNotice(
        '恢复失败，旧稿已保留。' + (error instanceof Error ? error.message : '请检查本机存储。'),
      );
    }
  }

  // 3D 预览防抖：拖动中每帧换时间轴会重建舞台，停手 350ms 后再喂
  useEffect(() => {
    const timer = setTimeout(() => setPreviewRaw(raw), 350);
    return () => clearTimeout(timer);
  }, [raw]);

  const eventToField = useCallback(
    (event: ReactPointerEvent): Point => {
      const rect = svgRef.current?.getBoundingClientRect();
      if (!rect) return [0, 0];
      return clampToField(
        snapPoint(clientToField(event.clientX, event.clientY, rect, field, VIEW_PAD), snapMode),
        field,
      );
    },
    [field, snapMode],
  );

  const nudge = useCallback(
    (ids: readonly string[], dx: number, dy: number) => {
      if (!currentSet || ids.length === 0) return;
      commit(movePerformers(raw, currentSet.id, ids, dx, dy));
    },
    [commit, currentSet, raw],
  );

  function onPointDown(event: ReactPointerEvent, performerId: string) {
    if (!currentSet) return;
    event.stopPropagation();
    event.preventDefault();
    const pos = performers.find((p) => p.id === performerId)?.positions[currentSet.id];
    let ids = selected;
    if (event.shiftKey) {
      ids = selected.includes(performerId)
        ? selected.filter((id) => id !== performerId)
        : [...selected, performerId];
    } else if (!selected.includes(performerId)) {
      ids = [performerId];
    }
    setSelected(ids);
    setFocused(performerId);
    if (pos) {
      const startPositions = new Map<string, Point>();
      for (const id of ids) {
        const p = performers.find((item) => item.id === id)?.positions[currentSet.id];
        if (p) startPositions.set(id, p);
      }
      dragRef.current = {
        startField: eventToField(event),
        startPositions,
        snapshot: raw,
        moved: false,
      };
      svgRef.current?.setPointerCapture(event.pointerId);
    }
  }

  function onSvgDown(event: ReactPointerEvent) {
    if (!currentSet) return;
    boxRef.current = { start: eventToField(event), additive: event.shiftKey };
    setBox({ a: boxRef.current.start, b: boxRef.current.start });
    svgRef.current?.setPointerCapture(event.pointerId);
  }

  function onSvgMove(event: ReactPointerEvent) {
    if (!currentSet) return;
    const point = eventToField(event);
    const drag = dragRef.current;
    if (drag) {
      const dx = point[0] - drag.startField[0];
      const dy = point[1] - drag.startField[1];
      if (!drag.moved && Math.hypot(dx, dy) < 0.02) return;
      if (!drag.moved) {
        drag.moved = true;
        setPast((prev) => [...prev.slice(-(HISTORY_LIMIT - 1)), drag.snapshot]);
        setFuture([]);
      }
      // 从拖动起点快照按总位移算，避免逐帧累积误差；单人拖动时用被拖人的点位直接落位
      const ids = [...drag.startPositions.keys()];
      setRaw(movePerformers(drag.snapshot, currentSet.id, ids, dx, dy));
      return;
    }
    if (boxRef.current) setBox({ a: boxRef.current.start, b: point });
  }

  function onSvgUp() {
    dragRef.current = null;
    if (boxRef.current && box && currentSet) {
      const [minX, maxX] = [Math.min(box.a[0], box.b[0]), Math.max(box.a[0], box.b[0])];
      const [minY, maxY] = [Math.min(box.a[1], box.b[1]), Math.max(box.a[1], box.b[1])];
      const inside = performers
        .filter((p) => {
          const pos = p.positions[currentSet.id];
          return pos && pos[0] >= minX && pos[0] <= maxX && pos[1] >= minY && pos[1] <= maxY;
        })
        .map((p) => p.id);
      setSelected((prev) =>
        boxRef.current?.additive ? [...new Set([...prev, ...inside])] : inside,
      );
      if (inside.length > 0) setFocused(inside[0]!);
    }
    boxRef.current = null;
    setBox(null);
  }

  function onPointKeyDown(event: React.KeyboardEvent, performerId: string) {
    const step = snapMode === 'off' ? 0.1 : SNAP_STEPS[snapMode];
    const ids = selected.includes(performerId) && selected.length > 0 ? selected : [performerId];
    switch (event.key) {
      case 'ArrowLeft':
        event.preventDefault();
        nudge(ids, -step, 0);
        break;
      case 'ArrowRight':
        event.preventDefault();
        nudge(ids, step, 0);
        break;
      case 'ArrowUp':
        event.preventDefault();
        nudge(ids, 0, -step);
        break;
      case 'ArrowDown':
        event.preventDefault();
        nudge(ids, 0, step);
        break;
      default:
        break;
    }
  }

  async function importFile(file: File, kind: 'csv' | 'json') {
    setNotice('');
    try {
      if (file.size > TIMELINE_FILE_MAX_BYTES) throw new Error('文件超过 2 MB，请精简后再导入。');
      const text = await file.text();
      if (kind === 'csv') {
        const converted = csvToTimeline(text, {
          bpm: parsed.ok ? parsed.data.bpm : undefined,
          meter: parsed.ok ? parsed.data.meter : undefined,
          avatar: parsed.ok ? parsed.data.avatar : undefined,
          lesson: typeof raw.lesson === 'string' ? raw.lesson : undefined,
          field,
        });
        parseTimelineV1(converted);
        commit(converted);
      } else {
        const json: unknown = JSON.parse(text);
        parseTimelineV1(json);
        if (!json || typeof json !== 'object' || Array.isArray(json))
          throw new Error('JSON 应是一个时间轴对象');
        if (!canPublishTimeline(json))
          throw new Error('带购买许可的时间轴可在课程中使用，不能重新上架为作品。');
        commit(json as RawTimeline);
      }
      setSetIndex(0);
      setSelected([]);
      setFocused(null);
      setNotice(kind === 'csv' ? 'CSV 已导入。' : 'JSON 已导入。');
    } catch (error) {
      setNotice(
        error instanceof CsvFormatError
          ? `导入失败：${error.message}`
          : `导入失败：${error instanceof Error ? error.message : '文件读不了'}`,
      );
    }
  }

  function changeBeats(index: number, value: number) {
    if (!Number.isInteger(value) || value <= 0) return;
    const nextBeats = [...beats];
    nextBeats[index] = value;
    try {
      commit(withSegmentBeats(raw, nextBeats));
    } catch {
      // 拍数不合法时保持原值（输入框按 key 重挂会还原）
    }
  }

  function addSetAt(index: number) {
    const { raw: next, setId } = addSet(raw, index);
    commit(next);
    setSetIndex(getSets(next).findIndex((s) => s.id === setId));
  }

  const focusedPerformer =
    performers.find((p) => p.id === focused) ??
    performers.find((p) => p.id === selected[0]) ??
    null;
  const focusedPos =
    focusedPerformer && currentSet ? focusedPerformer.positions[currentSet.id] : undefined;
  const missing =
    !focusedPos && focusedPerformer && currentSet
      ? warnings.find(
          (w) =>
            w.kind === 'missing' &&
            w.performerId === focusedPerformer.id &&
            w.setId === currentSet.id,
        )
      : undefined;
  const estimate = missing?.kind === 'missing' ? missing.estimate : undefined;

  const bounds = viewBounds(field, VIEW_PAD);
  const gridLines = useMemo(() => {
    const vertical: { x: number; major: boolean }[] = [];
    for (let x = Math.ceil(-field.width / 2); x <= field.width / 2; x += 1)
      vertical.push({ x, major: x % 5 === 0 });
    const horizontal: { y: number; major: boolean }[] = [];
    for (let y = Math.ceil(-field.depth / 2); y <= field.depth / 2; y += 1)
      horizontal.push({ y, major: y % 5 === 0 });
    const yards: number[] = [];
    for (let k = 1; k * 5 * YARD_M <= field.depth / 2; k += 1) {
      yards.push(k * 5 * YARD_M, -k * 5 * YARD_M);
    }
    return { vertical, horizontal, yards };
  }, [field]);

  const unitWarning = parsed.ok && parsed.data.field.unit !== 'm';
  const saveText = parsed.ok ? timelineFileText(raw) : null;
  const savedFile = saveText ? uploaded.get(saveText) : undefined;

  const attachedToWork = Boolean(savedFile && workItem && workItem.fileIds.includes(savedFile.id));

  /** 上传成功后把 fileId PATCH 追加到作品（带版本号）；已在作品里或已满时 buildWorkPatch 返回 null */
  async function attachToWork(fileId: string, name: string) {
    if (!workItem || !saveText) return;
    setAttaching(true);
    try {
      const body = buildWorkPatch(workItem, fileId);
      if (!body) {
        if (workItem.fileIds.includes(fileId)) {
          setNotice(`已存到作品《${workItem.title}》：${name}`);
        } else {
          setSaveFailure({
            text: saveText,
            message: `作品文件已满（最多 ${MAX_WORK_FILES} 个），先在创作中心去掉一个文件再存。`,
          });
        }
        return;
      }
      await call(() =>
        api.PATCH('/api/v1/studio/items/{id}', {
          params: {
            path: { id: workItem.id },
            header: { 'Idempotency-Key': idempotencyKey() },
          },
          body,
        }),
      );
      setNotice(`已存到作品《${workItem.title}》`);
      void queryClient.invalidateQueries({ queryKey: ['studio-item', workItem.id] });
      void queryClient.invalidateQueries({ queryKey: ['studio-items'] });
    } catch (error) {
      setSaveFailure({
        text: saveText,
        message: `文件已上传，但挂到作品失败：${errorText(error)}。再点一次不会重复上传。`,
      });
    } finally {
      setAttaching(false);
    }
  }

  async function saveAsWorkFile() {
    if (!saveText || !parsed.ok || !workItem || !workEditable) return;
    if (!canPublishTimeline(raw)) {
      setSaveFailure({
        text: saveText,
        message: '带购买许可的时间轴可在课程中使用，不能重新上架为作品。',
      });
      return;
    }
    const again = uploaded.get(saveText);
    if (again) {
      await attachToWork(again.id, again.name);
      return;
    }
    if (workItem.fileIds.length >= MAX_WORK_FILES) {
      setSaveFailure({
        text: saveText,
        message: `作品文件已满（最多 ${MAX_WORK_FILES} 个），先在创作中心去掉一个文件再存。`,
      });
      return;
    }
    const name = timelineFileName(saveTitle || workItem.title);
    const file = new File([saveText], name, { type: 'application/json' });
    if (file.size > TIMELINE_FILE_MAX_BYTES) {
      setSaveFailure({ text: saveText, message: '时间轴超过 2 MB，精简后再存。' });
      return;
    }
    setSaveFailure(null);
    setSaveProgress(0);
    let uploadedId = '';
    try {
      parseTimelineV1(raw); // 存之前再用 XM_TIMELINE_V1 校验一遍，解析不过不上传
      uploadedId = await uploadMedia(file, name, setSaveProgress, 'MARKET_ASSET');
      setUploaded((prev) => new Map(prev).set(saveText, { id: uploadedId, name }));
    } catch (error) {
      setSaveFailure({ text: saveText, message: timelineSaveError(error) });
      return;
    } finally {
      setSaveProgress(null);
    }
    await attachToWork(uploadedId, name);
  }

  /** 本机没有草稿时，试读作品已有文件里第一个能解析成 XM_TIMELINE_V1 的 JSON */
  async function loadWorkTimeline() {
    if (!workItem) return;
    setLoadWorkBusy(true);
    setNotice('');
    try {
      for (const fileId of workItem.fileIds) {
        const asset = await call(() =>
          api.GET('/api/v1/studio/items/{id}/files/{fileId}', {
            params: { path: { id: workItem.id, fileId } },
          }),
        );
        if (!asset.url) continue;
        const response = await fetch(asset.url);
        if (!response.ok) continue;
        const text = await response.text();
        if (text.length > TIMELINE_FILE_MAX_BYTES) continue;
        let json: unknown;
        try {
          json = JSON.parse(text);
        } catch {
          continue;
        }
        if (!json || typeof json !== 'object' || Array.isArray(json)) continue;
        if (!canPublishTimeline(json)) continue;
        parseTimelineV1(json);
        commit(json as RawTimeline);
        setSetIndex(0);
        setSelected([]);
        setFocused(null);
        setNotice('已载入作品里的时间轴。');
        return;
      }
      setNotice('作品文件里没找到能解析成时间轴的 JSON（可能都是 PDF 或 GLB）。');
    } catch (error) {
      setNotice(`载入失败：${errorText(error)}`);
    } finally {
      setLoadWorkBusy(false);
    }
  }

  return (
    <main className="pb-10">
      <AppBar title="队形编辑器" back="/studio" />
      <nav className="academy-index" aria-label="队形编辑区域">
        <a href="#drill-tools">文件与工具</a>
        {sets.length > 0 && <a href="#drill-sets">段落</a>}
        {!narrow && <a href="#drill-layout">场地</a>}
        <a href="#drill-seats">队员</a>
        <a href="#drill-preview">3D 预览</a>
      </nav>
      <div
        id="drill-tools"
        tabIndex={-1}
        className="scroll-mt-16 px-4 pt-4 lg:scroll-mt-32 [overflow-wrap:anywhere]"
      >
        {workItemId && (
          <p className="card-flat mb-3 px-4 py-3 text-sm" role="status">
            {workQuery.isPending ? (
              '正在读取作品…'
            ) : workQuery.isError ? (
              <>
                作品读取失败：{errorText(workQuery.error)}。可以先编辑，重新打开本页后再存回作品。
              </>
            ) : workItem ? (
              <>
                正在为《{workItem.title}》编辑 · {ITEM_STATUS[workItem.status]} · 已有{' '}
                {workItem.fileIds.length}/{MAX_WORK_FILES} 个文件
                {!workEditable && '（当前状态不能追加文件）'}
                {!hadDraft && workItem.fileIds.length > 0 && (
                  <button
                    type="button"
                    className="btn btn-ghost btn-sm ml-2"
                    disabled={loadWorkBusy}
                    onClick={() => void loadWorkTimeline()}
                  >
                    {loadWorkBusy ? '载入中…' : '载入作品里的时间轴'}
                  </button>
                )}
              </>
            ) : null}
          </p>
        )}
        {/* 工具条 */}
        <div className="flex flex-wrap items-center gap-2 text-sm">
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={past.length === 0}
            onClick={undo}
          >
            撤销
          </button>
          <button
            type="button"
            className="btn btn-ghost btn-sm"
            disabled={future.length === 0}
            onClick={redo}
          >
            重做
          </button>
          <span className="text-xs text-muted" role="group" aria-label="吸附">
            吸附：
            {(
              [
                ['off', '关'],
                ['half', '0.5 米'],
                ['step', '一步（8 步 5 码）'],
              ] as [SnapMode, string][]
            ).map(([mode, label]) => (
              <button
                key={mode}
                type="button"
                aria-pressed={snapMode === mode}
                onClick={() => setSnapMode(mode)}
                className={clsx(
                  'ml-1 rounded-[3px] px-2 py-1 text-xs font-semibold',
                  snapMode === mode ? 'bg-navy text-white' : 'bg-surface text-navy',
                )}
              >
                {label}
              </button>
            ))}
          </span>
          <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-navy">
            <input
              type="checkbox"
              checked={showYards}
              onChange={(e) => setShowYards(e.target.checked)}
              className="size-4 accent-[var(--color-navy)]"
            />
            码线叠加（5 码）
          </label>
          <span className="ml-auto flex flex-wrap gap-3 text-xs font-semibold text-navy">
            <label className="cursor-pointer underline underline-offset-2">
              导入 CSV
              <input
                type="file"
                accept=".csv,text/csv"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void importFile(file, 'csv');
                }}
              />
            </label>
            <label className="cursor-pointer underline underline-offset-2">
              导入 JSON
              <input
                type="file"
                accept=".json,application/json"
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  e.target.value = '';
                  if (file) void importFile(file, 'json');
                }}
              />
            </label>
            <button
              type="button"
              className="underline underline-offset-2"
              onClick={() =>
                downloadText(
                  `${fileBaseName(raw)}.timeline.json`,
                  JSON.stringify(raw, null, 2),
                  'application/json',
                )
              }
            >
              导出 JSON
            </button>
            <button
              type="button"
              className="underline underline-offset-2 disabled:opacity-40"
              disabled={!parsed.ok}
              onClick={() => {
                if (parsed.ok)
                  downloadText(
                    `${fileBaseName(raw)}.csv`,
                    timelineToCsv(parsed.data),
                    'text/csv;charset=utf-8',
                  );
              }}
            >
              导出 CSV
            </button>
            <button
              type="button"
              className="underline underline-offset-2"
              onClick={() => {
                commit(sampleDrillTimeline());
                setSetIndex(0);
                setSelected([]);
                setFocused(null);
              }}
            >
              载入示例
            </button>
          </span>
        </div>
        <p className="mt-1.5 text-xs text-muted" role="status">
          {draftError
            ? '本机自动保存失败，请先导出 JSON 备份。'
            : '当前稿只保存在本机。换设备前请导出 JSON 备份。'}
          {savedAt ? ` 上次保存 ${savedAt.toLocaleTimeString('zh-CN')}` : ''}
          {notice ? ` ${notice}` : ''}
        </p>
        <div id="drill-comparison" className="scroll-mt-20">
          {localVersions && hasLegacy && (
            <button
              type="button"
              onClick={() => void recoverLegacy()}
              className="min-h-11 text-sm font-semibold text-navy underline"
            >
              恢复本机未记录账号的旧稿
            </button>
          )}
          {localVersions && (
            <RevisionPanel
              key={scope}
              scope={scope}
              raw={raw}
              onLocate={(setId, performerId) => locate(setId, performerId, true)}
              onRestore={(next) => {
                commit(next);
                setSetIndex(0);
                setSelected([]);
                setFocused(null);
                setLookingAt(false);
                setNotice('本机版本已恢复，可撤销。');
              }}
            />
          )}
        </div>
        {/* 存为作品文件：从作品进入时上传后 PATCH 挂到这件作品上；随手画（不带 work）只提示去向，不显示按钮 */}
        {workItemId ? (
          <div className="card-flat mt-3 flex flex-wrap items-center gap-2 px-3 py-2.5 text-sm">
            <label className="flex items-center gap-2 text-xs font-semibold text-navy">
              作品文件标题
              <input
                value={saveTitle}
                onChange={(e) => setSaveTitle(e.target.value)}
                maxLength={60}
                placeholder={workItem?.title ?? '时间轴'}
                aria-label="作品文件标题"
                className="h-9 w-44 rounded-[3px] bg-surface px-2 text-sm font-normal text-ink"
              />
            </label>
            {attachedToWork && workItem ? (
              <p className="inline-flex min-w-0 flex-wrap items-center gap-1.5 text-xs font-semibold text-lv-deep">
                <CircleCheck aria-hidden="true" className="size-4 shrink-0" />
                <span className="truncate" title={savedFile?.id}>
                  已存到作品《{workItem.title}》
                </span>
                <Link href="/studio" className="text-navy underline underline-offset-2">
                  回到创作中心
                </Link>
              </p>
            ) : (
              <button
                type="button"
                disabled={
                  !parsed.ok ||
                  saveProgress !== null ||
                  attaching ||
                  workQuery.isPending ||
                  workQuery.isError ||
                  !workItem ||
                  !workEditable
                }
                onClick={() => void saveAsWorkFile()}
                className="btn btn-navy btn-sm"
              >
                <FilePlus2 aria-hidden="true" className="size-4" />
                {attaching
                  ? '挂到作品中…'
                  : saveProgress !== null
                    ? `上传中 ${Math.round(saveProgress * 100)}%`
                    : savedFile
                      ? '再试挂到作品'
                      : '存为作品文件'}
              </button>
            )}
            <span className="text-xs text-muted">
              上传后直接追加到这件作品的文件里（最多 {MAX_WORK_FILES} 个）；内容没变不会重复上传。
            </span>
            {workQuery.isPending && <p className="w-full text-xs text-muted">正在读取作品…</p>}
            {workQuery.isError && (
              <p className="w-full text-xs text-zhu-text">
                作品读取失败，暂时不能存回，请重新打开本页。
              </p>
            )}
            {workItem && !workEditable && (
              <p className="w-full text-xs text-teng-text">
                作品当前是「{ITEM_STATUS[workItem.status]}
                」，只有草稿/已下架的作品能在这里追加文件。
              </p>
            )}
            {workItem && workItem.fileIds.length >= MAX_WORK_FILES && !attachedToWork && (
              <p className="w-full text-xs text-teng-text">
                作品文件已满（{MAX_WORK_FILES} 个），先在创作中心去掉一个文件再存。
              </p>
            )}
            {savedFile && !attachedToWork && (
              <p className="w-full text-xs text-muted">
                已上传《{savedFile.name}》，还没挂到作品上；再点一次按钮只重试挂接，不会重复上传。
              </p>
            )}
            {saveFailure && saveText === saveFailure.text && (
              <p role="alert" className="w-full text-xs text-zhu-text">
                {saveFailure.message}
              </p>
            )}
            {!parsed.ok && (
              <p className="w-full text-xs text-zhu-text">
                当前时间轴解析不过（{parsed.error}），修好后才能存。
              </p>
            )}
          </div>
        ) : (
          <p className="card-flat mt-3 px-3 py-2.5 text-sm text-muted" role="note">
            从作品表单进入编辑器，才能直接存到作品上；也可以导出
            JSON，在作品表单里“从文件载入”再存为作品文件。
          </p>
        )}
        {!parsed.ok && (
          <p className="mt-2 text-sm font-semibold text-zhu-text" role="alert">
            当前时间轴解析不过，先修好才能预览和导出：{parsed.error}
          </p>
        )}
        {unitWarning && (
          <p className="mt-2 text-sm text-teng-deep" role="status">
            本文件单位为 {parsed.ok ? parsed.data.field.unit : ''}，3D
            播放按米显示，编辑器不自动换算。
          </p>
        )}
        {narrow && (
          <p className="card-flat mt-3 px-4 py-3 text-sm text-muted">
            请在电脑上拖动编辑；手机上可以用下面的数值输入和方向键调整点位，并能导出文件。
          </p>
        )}

        {/* set 条 */}
        {sets.length > 0 && (
          <div
            id="drill-sets"
            tabIndex={-1}
            ref={setBarRef}
            className="mt-3 flex scroll-mt-16 flex-wrap items-stretch gap-2 lg:scroll-mt-32"
            aria-label="set 列表"
          >
            {lookingAt && (
              <a
                className="inline-flex min-h-11 items-center text-sm font-semibold text-navy underline"
                href="#drill-comparison"
              >
                回到差异清单
              </a>
            )}
            {sets.map((set, index) => (
              <div
                key={set.id}
                className={clsx(
                  'flex items-center gap-1.5 rounded-[3px] border px-2 py-1.5 text-xs',
                  index === currentIndex
                    ? 'border-navy bg-white shadow-[var(--shadow-card)]'
                    : 'border-line bg-surface/60',
                )}
                onDragOver={(e) => e.preventDefault()}
                onDrop={(e) => {
                  e.preventDefault();
                  const from = dragSetRef.current;
                  if (from === null || from === index) return;
                  commit(moveSet(raw, from, index));
                  setSetIndex(index);
                }}
              >
                <span
                  className="cursor-grab px-1 font-semibold text-muted"
                  draggable={!narrow}
                  onDragStart={() => {
                    dragSetRef.current = index;
                  }}
                  title="拖动排序"
                  aria-hidden="true"
                >
                  ⠿
                </span>
                <button
                  type="button"
                  aria-pressed={index === currentIndex}
                  onClick={() => setSetIndex(index)}
                  className={clsx(
                    'font-num text-sm',
                    index === currentIndex ? 'text-navy' : 'text-muted',
                  )}
                >
                  Set {set.id}
                  {set.count > 0 && (
                    <span className="block font-sans text-xs font-normal tabular-nums">
                      第 {set.count} 拍末到位
                    </span>
                  )}
                </button>
                {index === 0 ? (
                  <span className="text-muted">起点</span>
                ) : (
                  <label className="flex items-center gap-1 text-muted">
                    本段
                    <BeatsInput
                      key={`${set.id}-${beats[index]}`}
                      value={beats[index]!}
                      onCommit={(v) => changeBeats(index, v)}
                    />
                    拍
                  </label>
                )}
                <button
                  type="button"
                  aria-label={`把 Set ${set.id} 前移`}
                  disabled={index === 0}
                  onClick={() => {
                    commit(moveSet(raw, index, index - 1));
                    setSetIndex(index - 1);
                  }}
                  className="px-1 font-semibold text-navy disabled:opacity-30"
                >
                  ◀
                </button>
                <button
                  type="button"
                  aria-label={`把 Set ${set.id} 后移`}
                  disabled={index === sets.length - 1}
                  onClick={() => {
                    commit(moveSet(raw, index, index + 1));
                    setSetIndex(index + 1);
                  }}
                  className="px-1 font-semibold text-navy disabled:opacity-30"
                >
                  ▶
                </button>
                <button
                  type="button"
                  aria-label={`在 Set ${set.id} 后新增 set`}
                  onClick={() => addSetAt(index + 1)}
                  className="px-1 font-semibold text-navy"
                >
                  ＋
                </button>
                <button
                  type="button"
                  aria-label={`删除 Set ${set.id}`}
                  disabled={sets.length <= 1}
                  onClick={() => {
                    commit(deleteSet(raw, index));
                    setSetIndex(Math.max(0, Math.min(currentIndex, sets.length - 2)));
                  }}
                  className="px-1 font-semibold text-zhu-text disabled:opacity-30"
                >
                  删除
                </button>
              </div>
            ))}
            <button
              type="button"
              onClick={() => addSetAt(sets.length)}
              className="btn btn-ghost btn-sm self-center"
            >
              新增 set（16 拍）
            </button>
          </div>
        )}

        <div className="mt-3 grid gap-4 lg:grid-cols-[minmax(0,7fr)_minmax(0,5fr)] lg:items-start">
          <div className="space-y-3">
            {/* 2D 俯视场地（窄屏隐藏，手机用数值编辑） */}
            {!narrow && (
              <section
                id="drill-layout"
                tabIndex={-1}
                className="card scroll-mt-16 px-3 py-3 lg:scroll-mt-32"
                aria-label="2D 队形场地"
              >
                <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted">
                  <p>
                    Set {currentSet?.id} 点位（{sets.length} 个 set · {performers.length} 人）：
                    拖动点位移动，空白处拖动框选，点选后可用方向键微调。
                  </p>
                  <p className="font-num">
                    场地 {field.width} × {field.depth} {field.unit}（米）
                  </p>
                </div>
                <svg
                  ref={svgRef}
                  viewBox={`${bounds.minX} ${bounds.minY} ${bounds.width} ${bounds.height}`}
                  className="mt-2 h-auto w-full touch-none select-none"
                  role="application"
                  aria-label="俯视场地：在此拖动队员点位"
                  onPointerDown={onSvgDown}
                  onPointerMove={onSvgMove}
                  onPointerUp={onSvgUp}
                  onPointerCancel={onSvgUp}
                >
                  <rect
                    x={bounds.minX}
                    y={bounds.minY}
                    width={bounds.width}
                    height={bounds.height}
                    fill="#f4f7fb"
                  />
                  {gridLines.vertical.map((line) => (
                    <line
                      key={`v${line.x}`}
                      x1={line.x}
                      y1={-field.depth / 2}
                      x2={line.x}
                      y2={field.depth / 2}
                      stroke={line.major ? '#9db3c9' : '#dce3ec'}
                      strokeWidth={line.major ? 0.05 : 0.025}
                      pointerEvents="none"
                    />
                  ))}
                  {gridLines.horizontal.map((line) => (
                    <line
                      key={`h${line.y}`}
                      x1={-field.width / 2}
                      y1={line.y}
                      x2={field.width / 2}
                      y2={line.y}
                      stroke={line.major ? '#9db3c9' : '#dce3ec'}
                      strokeWidth={line.major ? 0.05 : 0.025}
                      pointerEvents="none"
                    />
                  ))}
                  {showYards &&
                    gridLines.yards.map((y, i) => (
                      <g key={`yard${i}`} pointerEvents="none">
                        <line
                          x1={-field.width / 2}
                          y1={y}
                          x2={field.width / 2}
                          y2={y}
                          stroke="#c48a16"
                          strokeWidth={0.06}
                          strokeDasharray="0.35 0.18"
                        />
                        <text
                          x={-field.width / 2 + 0.2}
                          y={y - 0.15}
                          fontSize={0.55}
                          fill="#c48a16"
                        >
                          {Math.round(y / YARD_M)} 码线
                        </text>
                      </g>
                    ))}
                  {/* 走位轨迹 */}
                  {performers.map((performer) => {
                    const points = sets
                      .map((s) => performer.positions[s.id])
                      .filter((p): p is Point => Boolean(p))
                      .map((p) => `${p[0]},${p[1]}`)
                      .join(' ');
                    if (!points.includes(' ')) return null;
                    return (
                      <polyline
                        key={`trail-${performer.id}`}
                        points={points}
                        fill="none"
                        stroke={sectionColor(performer.section)}
                        strokeWidth={selected.includes(performer.id) ? 0.07 : 0.045}
                        opacity={0.35}
                        pointerEvents="none"
                      />
                    );
                  })}
                  <rect
                    x={-field.width / 2}
                    y={-field.depth / 2}
                    width={field.width}
                    height={field.depth}
                    fill="none"
                    stroke="#1a3a5c"
                    strokeWidth={0.09}
                    pointerEvents="none"
                  />
                  <line
                    x1={-0.5}
                    y1={0}
                    x2={0.5}
                    y2={0}
                    stroke="#1a3a5c"
                    strokeWidth={0.05}
                    pointerEvents="none"
                  />
                  <line
                    x1={0}
                    y1={-0.5}
                    x2={0}
                    y2={0.5}
                    stroke="#1a3a5c"
                    strokeWidth={0.05}
                    pointerEvents="none"
                  />
                  <text
                    x={0}
                    y={field.depth / 2 + 0.85}
                    textAnchor="middle"
                    fontSize={0.7}
                    fill="#1a3a5c"
                    pointerEvents="none"
                  >
                    看台（下方）
                  </text>
                  {box && (
                    <rect
                      x={Math.min(box.a[0], box.b[0])}
                      y={Math.min(box.a[1], box.b[1])}
                      width={Math.abs(box.a[0] - box.b[0])}
                      height={Math.abs(box.a[1] - box.b[1])}
                      fill="#2f64b5"
                      opacity={0.18}
                      stroke="#2f64b5"
                      strokeWidth={0.04}
                      pointerEvents="none"
                    />
                  )}
                  {currentSet &&
                    performers.map((performer) => {
                      const pos = performer.positions[currentSet.id];
                      const isSelected = selected.includes(performer.id);
                      const isFocused = focused === performer.id;
                      if (!pos)
                        return (
                          <g key={performer.id} pointerEvents="none">
                            <circle
                              cx={0}
                              cy={0}
                              r={0.32}
                              fill="none"
                              stroke="#5e7184"
                              strokeDasharray="0.12 0.1"
                              opacity={0}
                            />
                          </g>
                        );
                      return (
                        <g
                          key={performer.id}
                          tabIndex={0}
                          role="button"
                          aria-label={`${performer.id}（${sectionLabel(performer.section)}），Set ${currentSet.id} 位置 ${snapValue(pos[0], 'off')}, ${snapValue(pos[1], 'off')} 米，可用方向键微调`}
                          onPointerDown={(e) => onPointDown(e, performer.id)}
                          onKeyDown={(e) => onPointKeyDown(e, performer.id)}
                          onFocus={() => setFocused(performer.id)}
                          style={{ cursor: 'move', outline: 'none' }}
                        >
                          {(isSelected || isFocused) && (
                            <circle
                              cx={pos[0]}
                              cy={pos[1]}
                              r={0.62}
                              fill="none"
                              stroke={isFocused ? '#d6402e' : '#1a3a5c'}
                              strokeWidth={0.07}
                            />
                          )}
                          {warnedIds.has(performer.id) && (
                            <circle
                              cx={pos[0]}
                              cy={pos[1]}
                              r={0.78}
                              fill="none"
                              stroke="#c48a16"
                              strokeWidth={0.05}
                              strokeDasharray="0.22 0.14"
                              pointerEvents="none"
                            />
                          )}
                          <circle
                            cx={pos[0]}
                            cy={pos[1]}
                            r={0.42}
                            fill={sectionColor(performer.section)}
                            stroke="#fff"
                            strokeWidth={0.07}
                          />
                          <text
                            x={pos[0]}
                            y={pos[1] - 0.62}
                            textAnchor="middle"
                            fontSize={0.62}
                            fill="#1a3a5c"
                            pointerEvents="none"
                          >
                            {performer.id}
                          </text>
                        </g>
                      );
                    })}
                </svg>
                <p className="mt-1 text-xs text-muted">
                  网格每 1 米一条细线、每 5 米一条粗线；y 正方向朝下是看台。没给当前 set
                  点位的人不显示（导入的旧文件可能缺）。
                </p>
              </section>
            )}

            {/* 队员面板：声部批量选择 + 数值/按键编辑（手机唯一编辑方式） */}
            <section
              id="drill-seats"
              tabIndex={-1}
              className="card scroll-mt-16 px-4 py-3 text-sm lg:scroll-mt-32"
              aria-label="队员"
            >
              <div className="flex flex-wrap items-center gap-2">
                <span className="title text-base">队员</span>
                {sections.map((section) => (
                  <button
                    key={section}
                    type="button"
                    className="btn btn-ghost btn-sm"
                    onClick={() => {
                      const ids = performers.filter((p) => p.section === section).map((p) => p.id);
                      setSelected(ids);
                      if (ids[0]) setFocused(ids[0]);
                    }}
                  >
                    选{sectionLabel(section)}
                  </button>
                ))}
                <button
                  type="button"
                  className="text-xs font-semibold text-muted underline underline-offset-2"
                  onClick={() => {
                    setSelected([]);
                    setFocused(null);
                  }}
                >
                  取消选择
                </button>
              </div>
              <ul className="mt-2 max-h-48 space-y-1 overflow-auto" aria-label="队员列表">
                {performers.map((performer) => {
                  const pos = currentSet ? performer.positions[currentSet.id] : undefined;
                  const active = selected.includes(performer.id);
                  return (
                    <li key={performer.id}>
                      <button
                        type="button"
                        aria-pressed={active}
                        onClick={(e) => {
                          if (e.shiftKey)
                            setSelected((prev) =>
                              prev.includes(performer.id)
                                ? prev.filter((id) => id !== performer.id)
                                : [...prev, performer.id],
                            );
                          else setSelected([performer.id]);
                          setFocused(performer.id);
                        }}
                        className={clsx(
                          'flex w-full items-center gap-2 rounded-[3px] px-2 py-2 text-left',
                          active ? 'bg-surface font-semibold text-navy' : 'text-ink',
                        )}
                      >
                        <span
                          className="size-3 shrink-0 rounded-full"
                          style={{ background: sectionColor(performer.section) }}
                          aria-hidden="true"
                        />
                        <span className="font-num">{performer.id}</span>
                        <span className="text-xs text-muted">
                          {sectionLabel(performer.section)}
                        </span>
                        <span className="ml-auto font-num text-sm text-muted">
                          {pos
                            ? `${snapValue(pos[0], 'off')}, ${snapValue(pos[1], 'off')} 米`
                            : `Set ${currentSet?.id} 无点位`}
                        </span>
                        {warnedIds.has(performer.id) && (
                          <span
                            className="tag"
                            style={{ ['--tag' as string]: 'var(--color-teng-text)' }}
                          >
                            有提示
                          </span>
                        )}
                      </button>
                    </li>
                  );
                })}
                {performers.length === 0 && (
                  <li className="text-muted">还没有队员，导入 CSV/JSON 或先载入示例。</li>
                )}
              </ul>

              {focusedPerformer && currentSet && (
                <div ref={positionRef} className="card-flat mt-3 px-3 py-3">
                  {lookingAt && (
                    <a
                      className="inline-flex min-h-11 items-center text-sm font-semibold text-navy underline"
                      href="#drill-comparison"
                    >
                      回到差异清单
                    </a>
                  )}
                  <p className="font-semibold">
                    {focusedPerformer.id}（{sectionLabel(focusedPerformer.section)}）· Set{' '}
                    {currentSet.id}
                    {selected.length > 1 ? `，共选中 ${selected.length} 人` : ''}
                  </p>
                  {!focusedPos && (
                    <p className="mt-1 text-sm text-muted">
                      {estimate
                        ? '点位缺失。下方是预览推算值，核对并应用坐标后才会写入。'
                        : '此人没有可参考的站位，请输入实际坐标。'}
                    </p>
                  )}
                  <NumericEditor
                    key={JSON.stringify([focusedPerformer.id, currentSet.id, focusedPos, estimate])}
                    performerId={focusedPerformer.id}
                    pos={focusedPos ?? estimate}
                    onApply={(point) =>
                      commit(setPosition(raw, currentSet.id, focusedPerformer.id, point))
                    }
                  />
                  <div className="mt-2 flex flex-wrap items-center gap-2">
                    <span className="text-xs text-muted">方向键微调（选中点位后）：</span>
                    {(
                      [
                        ['←', -1, 0],
                        ['→', 1, 0],
                        ['↑', 0, -1],
                        ['↓', 0, 1],
                      ] as const
                    ).map(([label, dx, dy]) => (
                      <button
                        key={label}
                        type="button"
                        aria-label={`向${label === '←' ? '左' : label === '→' ? '右' : label === '↑' ? '上（远离看台）' : '下（朝看台）'}移动`}
                        className="btn btn-ghost btn-sm min-w-11"
                        onClick={() =>
                          nudge(
                            selected.length > 0 ? selected : [focusedPerformer.id],
                            dx * (snapMode === 'off' ? 0.1 : SNAP_STEPS[snapMode]),
                            dy * (snapMode === 'off' ? 0.1 : SNAP_STEPS[snapMode]),
                          )
                        }
                      >
                        {label}
                      </button>
                    ))}
                    <label className="flex items-center gap-1.5 text-xs text-muted">
                      声部
                      <select
                        aria-label="队员声部"
                        value={focusedPerformer.section}
                        onChange={(e) =>
                          commit(setPerformerSection(raw, focusedPerformer.id, e.target.value))
                        }
                        className="h-9 rounded-[3px] bg-surface px-2 text-sm text-ink"
                      >
                        {[...new Set([...sections, ...STAGE_ROLES])].map((s) => (
                          <option key={s} value={s}>
                            {sectionLabel(s)}（{s}）
                          </option>
                        ))}
                      </select>
                    </label>
                    <button
                      type="button"
                      className="ml-auto text-xs font-semibold text-zhu-text underline underline-offset-2"
                      onClick={() => {
                        commit(deletePerformer(raw, focusedPerformer.id));
                        setSelected((prev) => prev.filter((id) => id !== focusedPerformer.id));
                        setFocused(null);
                      }}
                    >
                      删除这名队员
                    </button>
                  </div>
                </div>
              )}

              <AddPerformer
                performers={performers}
                onAdd={(id, section) => {
                  const next = addPerformer(raw, id, section, [0, 0]);
                  commit(next);
                  setSelected([id]);
                  setFocused(id);
                }}
              />
            </section>
          </div>

          {/* 3D 预览与提示 */}
          <div className="min-w-0 space-y-3 lg:sticky lg:top-[7.5rem]">
            <section
              id="drill-preview"
              tabIndex={-1}
              className="scroll-mt-16 lg:scroll-mt-32"
              aria-label="3D 预览"
            >
              {previewParsed.ok ? (
                <div className="overflow-hidden rounded-[4px] border border-line bg-paper">
                  <Timeline3DPlayer
                    timeline={previewParsed.data}
                    mode="DRILL_3D"
                    onProgress={() => {}}
                  />
                </div>
              ) : (
                <p className="card px-4 py-4 text-sm text-zhu-text">
                  3D 预览暂时打不开：{previewParsed.error}
                </p>
              )}
            </section>
            {parsed.ok && sets.length > 0 && performers.length > 0 && (
              <DrillWarnings warnings={warnings} onLocate={locate} />
            )}
            {parsed.ok && sets.length > 0 && performers.length > 0 && (
              <PersonalCueSheet timeline={parsed.data} />
            )}
            {parsed.ok && sets.length > 0 && performers.length > 0 && (
              <TeachingMappingPanel raw={raw} userId={userId} />
            )}
          </div>
        </div>
      </div>
    </main>
  );
}

/** 本段拍数输入：回车或失焦才提交，不合法就保持原值 */
function BeatsInput({ value, onCommit }: { value: number; onCommit: (v: number) => void }) {
  const [text, setText] = useState(String(value));
  const apply = () => {
    const next = Number(text);
    if (Number.isInteger(next) && next > 0 && next !== value) onCommit(next);
    else setText(String(value));
  };
  return (
    <input
      type="number"
      min={1}
      step={1}
      inputMode="numeric"
      aria-label="本段拍数"
      value={text}
      onChange={(e) => setText(e.target.value)}
      onBlur={apply}
      onKeyDown={(e) => {
        if (e.key === 'Enter') e.currentTarget.blur();
      }}
      className="h-8 w-14 rounded-[3px] bg-surface px-1.5 text-center font-num text-ink"
    />
  );
}

/** 坐标数值输入：键盘/手机的替代编辑方式，填米数，应用时夹进场地 */
function NumericEditor({
  performerId,
  pos,
  onApply,
}: {
  performerId: string;
  pos: Point | undefined;
  onApply: (point: Point) => void;
}) {
  const [xText, setXText] = useState(() => (pos ? String(snapValue(pos[0], 'off')) : ''));
  const [yText, setYText] = useState(() => (pos ? String(snapValue(pos[1], 'off')) : ''));
  const valid =
    Number.isFinite(Number(xText)) &&
    xText.trim() !== '' &&
    Number.isFinite(Number(yText)) &&
    yText.trim() !== '';
  return (
    <form
      className="mt-2 flex flex-wrap items-end gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        if (valid) onApply([Number(xText), Number(yText)]);
      }}
    >
      <label className="text-xs text-muted">
        x（米，右正）
        <input
          type="number"
          step="any"
          inputMode="decimal"
          aria-label={`${performerId} 的 x 坐标（米）`}
          value={xText}
          onChange={(e) => setXText(e.target.value)}
          className="mt-0.5 block h-10 w-24 rounded-[3px] bg-surface px-2 font-num text-base text-ink"
        />
      </label>
      <label className="text-xs text-muted">
        y（米，朝看台正）
        <input
          type="number"
          step="any"
          inputMode="decimal"
          aria-label={`${performerId} 的 y 坐标（米）`}
          value={yText}
          onChange={(e) => setYText(e.target.value)}
          className="mt-0.5 block h-10 w-24 rounded-[3px] bg-surface px-2 font-num text-base text-ink"
        />
      </label>
      <button type="submit" disabled={!valid} className="btn btn-navy btn-sm h-10">
        应用坐标
      </button>
      {!pos && (
        <span className="text-xs text-teng-text">该队员在这个 set 还没有点位，应用后会补上。</span>
      )}
      {pos && !valid && <span className="text-xs text-zhu-text">坐标要是数字。</span>}
    </form>
  );
}

function AddPerformer({
  performers,
  onAdd,
}: {
  performers: { id: string; section: string }[];
  onAdd: (id: string, section: string) => void;
}) {
  const [section, setSection] = useState('PERCUSSION');
  const nextId = useMemo(() => {
    const used = new Set(performers.map((p) => p.id));
    for (let n = 1; ; n += 1) if (!used.has(`p${n}`)) return `p${n}`;
  }, [performers]);
  return (
    <div className="mt-3 flex flex-wrap items-center gap-2 border-t border-line pt-3">
      <label className="flex items-center gap-1.5 text-xs text-muted">
        新队员声部
        <select
          aria-label="新队员声部"
          value={section}
          onChange={(e) => setSection(e.target.value)}
          className="h-9 rounded-[3px] bg-surface px-2 text-sm text-ink"
        >
          {STAGE_ROLES.map((s) => (
            <option key={s} value={s}>
              {sectionLabel(s)}（{s}）
            </option>
          ))}
        </select>
      </label>
      <button type="button" className="btn btn-ghost btn-sm" onClick={() => onAdd(nextId, section)}>
        添加队员（{nextId}，场地中心）
      </button>
      <span className="text-xs text-muted">新队员不写动作，播放时原地踏步。</span>
    </div>
  );
}
