import { PauseCircleOutlined, PlayCircleOutlined } from '@ant-design/icons';
import type { AvatarStageController, DrillStageController } from '@xmarching/timeline/stage3d';
import { Alert, Button, Card, Slider, Space, Typography } from 'antd';
import { useEffect, useMemo, useRef, useState } from 'react';
import { useI18n } from '../i18n';
import {
  parseTimelinePreview,
  stageModeOf,
  type TimelinePreviewParse,
} from './timeline-preview-model';

type AnyStage = AvatarStageController | DrillStageController;

/** 输入变化后等这么久再喂给 3D 舞台重建，免得逐字敲击反复建/毁 WebGL 场景。 */
const STAGE_DEBOUNCE_MS = 400;

/**
 * 课程工坊右侧的 3D 实时预览：JSON 合法时显示队形/示范员 3D 舞台，可播放、暂停、
 * 拖动进度；不合法时在预览区写出具体原因。three.js 只经动态 import() 按需加载，
 * 不进后台首屏包；组件卸载（或时间轴变化重建）时 dispose 释放 WebGL 资源。
 */
export function Timeline3DPreview({ text }: { text: string }) {
  const { pick, locale } = useI18n();
  const parsed = useMemo(() => parseTimelinePreview(text, locale), [text, locale]);

  // 防抖后的时间轴才喂给舞台；错误原因用即时解析的结果，输入时立刻能看到
  const [debounced, setDebounced] = useState<TimelinePreviewParse>(parsed);
  useEffect(() => {
    const timer = setTimeout(() => setDebounced(parsed), STAGE_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [parsed]);

  const stageRef = useRef<HTMLDivElement | null>(null);
  const controller = useRef<AnyStage | null>(null);
  const [stageReady, setStageReady] = useState(false);
  const [stageError, setStageError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [beat, setBeat] = useState(0);
  const beatRef = useRef(0);

  // 舞台只吃防抖后的时间轴；但当前输入不合法时立即停用——否则错误分支会卸载舞台 div，
  // 待输入恢复合法、防抖时间轴未变时 effect 不重跑，新 div 里会留一个空舞台且旧 WebGL 未释放
  const timeline = parsed.ok && debounced.ok ? debounced.timeline : null;
  const total = timeline ? Math.max(1, timeline.totalBeats) : 1;
  const mode = timeline ? stageModeOf(timeline) : 'avatar';

  // 输入变不合法时停播，避免错误解除后莫名自动续播（渲染期调整状态，React 推荐写法）
  const [wasOk, setWasOk] = useState(parsed.ok);
  if (parsed.ok !== wasOk) {
    setWasOk(parsed.ok);
    if (!parsed.ok) setPlaying(false);
  }

  useEffect(() => {
    const el = stageRef.current;
    if (!el || !timeline) return;
    let cancelled = false;
    beatRef.current = Math.min(beatRef.current, Math.max(1, timeline.totalBeats));
    void import('@xmarching/timeline/stage3d')
      .then((mod) => {
        if (cancelled) return;
        el.replaceChildren();
        const ctrl =
          stageModeOf(timeline) === 'drill'
            ? mod.createDrillStage(el, timeline)
            : mod.createAvatarStage(el, timeline);
        controller.current = ctrl;
        ctrl.setBeat(beatRef.current);
        setStageReady(true);
        setStageError(null);
      })
      .catch((error: unknown) => {
        if (!cancelled) setStageError(error instanceof Error ? error.message : String(error));
      });
    return () => {
      cancelled = true;
      controller.current?.dispose();
      controller.current = null;
      setStageReady(false);
    };
  }, [timeline]);

  // 播放时钟：按 bpm 推进拍号，只驱动舞台（高帧率）并节流同步滑块（React 状态）
  useEffect(() => {
    if (!playing || !timeline) return;
    let raf = 0;
    let last = performance.now();
    let lastUiSync = last;
    const step = (now: number) => {
      const dt = Math.min(0.1, (now - last) / 1000);
      last = now;
      const limit = Math.max(1, timeline.totalBeats);
      const next = beatRef.current + (dt * timeline.bpm) / 60;
      if (next >= limit) {
        beatRef.current = limit;
        controller.current?.setBeat(limit);
        setBeat(limit);
        setPlaying(false);
        return;
      }
      beatRef.current = next;
      controller.current?.setBeat(next);
      if (now - lastUiSync >= 90) {
        lastUiSync = now;
        setBeat(next);
      }
      raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => cancelAnimationFrame(raf);
  }, [playing, timeline]);

  const seek = (value: number) => {
    const clamped = Math.max(0, Math.min(total, value));
    beatRef.current = clamped;
    setBeat(clamped);
    controller.current?.setBeat(clamped);
  };
  const shownBeat = Math.min(beat, total);
  const finished = shownBeat >= total - 0.05 && !playing;

  return (
    <Card size="small" title={pick(['3D 预览', '3D preview'])}>
      {!parsed.ok ? (
        <Alert
          type="error"
          showIcon
          message={pick(['暂时无法预览', 'Preview unavailable'])}
          description={parsed.error}
        />
      ) : (
        <Space direction="vertical" size="middle" style={{ width: '100%' }}>
          <div
            ref={stageRef}
            style={{
              width: '100%',
              height: 360,
              borderRadius: 6,
              overflow: 'hidden',
              background: '#e9eff2',
            }}
          />
          {stageError ? (
            <Alert
              type="error"
              showIcon
              message={pick(['3D 预览加载失败', '3D preview failed to load'])}
              description={stageError}
            />
          ) : !stageReady ? (
            <Typography.Text type="secondary">
              {pick(['正在加载 3D 预览…', 'Loading 3D preview…'])}
            </Typography.Text>
          ) : null}
          <Space wrap>
            <Button
              type="primary"
              icon={playing ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
              disabled={!timeline}
              onClick={() => {
                if (!playing && beatRef.current >= total - 0.05) seek(0);
                setPlaying((p) => !p);
              }}
            >
              {playing
                ? pick(['暂停', 'Pause'])
                : finished
                  ? pick(['重播', 'Replay'])
                  : pick(['播放', 'Play'])}
            </Button>
            <Typography.Text type="secondary">
              {pick(['拍：', 'Beat: '])}
              {Math.floor(Math.min(shownBeat, total))} / {total}
              {timeline ? ` · ${timeline.bpm} BPM` : ''}
            </Typography.Text>
          </Space>
          <Slider
            min={0}
            max={total}
            step={0.05}
            value={shownBeat}
            disabled={!timeline}
            aria-label={pick(['预览进度（拍）', 'Preview progress (beats)'])}
            onChange={(value) => {
              setPlaying(false);
              seek(value);
            }}
          />
          <Typography.Text type="secondary">
            {mode === 'drill'
              ? pick([
                  '多人队形预览：拖动 3D 画面可旋转视角。场地 ',
                  'Formation preview: drag the 3D view to orbit. Field ',
                ])
              : pick([
                  '示范员预览：拖动 3D 画面可旋转视角。场地 ',
                  'Demonstrator preview: drag the 3D view to orbit. Field ',
                ])}
            {timeline
              ? `${timeline.field.width} × ${timeline.field.depth} ${timeline.field.unit}`
              : ''}
          </Typography.Text>
        </Space>
      )}
    </Card>
  );
}
