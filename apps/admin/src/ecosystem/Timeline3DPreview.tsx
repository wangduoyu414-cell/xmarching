import {
  hlsBuffer,
  pauseOutsideVideo,
  releaseHlsWhenIdle,
  releaseMedia,
} from '@xmarching/community-ui/media';
import { PauseCircleOutlined, PlayCircleOutlined, RedoOutlined } from '@ant-design/icons';
import {
  activeNarrationAt,
  activeTextCueAt,
  isVideoLesson,
  nextQuizCue,
  parseQuizCues,
  parseTextCues,
  stageRole,
  stageLabel,
  type TimelineQuizCue,
  type TimelineV1,
} from '@xmarching/timeline';
import type { AvatarStageController, DrillStageController } from '@xmarching/timeline/stage3d';
import { Alert, Button, Card, Radio, Slider, Space, Typography, Dropdown } from 'antd';
import {
  useEffect,
  useImperativeHandle,
  useMemo,
  useRef,
  useState,
  type Ref,
  type RefObject,
} from 'react';
import { useI18n } from '../i18n';
import type { Row } from '../management/model';
import { field, timelineEndMs, toBeat } from './timeline-editor-model';
import { stageModeOf } from './timeline-preview-model';

type AnyStage = AvatarStageController | DrillStageController;
export type PreviewControls = { seek: (ms: number) => void; stamp: () => number };

function useVideoSource(video: RefObject<HTMLVideoElement | null>, url: string | undefined) {
  const [failed, setFailed] = useState<string>();
  const src = url !== failed ? url : undefined;
  useEffect(() => {
    const el = video.current;
    if (!el || !src) return;
    let cancelled = false;
    let destroy: (() => void) | undefined;
    const fail = () => {
      if (!cancelled) setFailed(src);
    };
    const ua = navigator.userAgent;
    const native =
      /iPhone|iPad|iPod|Macintosh/.test(ua) &&
      !/Chrome|CriOS|FxiOS|Android/.test(ua) &&
      el.canPlayType('application/vnd.apple.mpegurl');
    const stop = pauseOutsideVideo(el);
    el.addEventListener('error', fail);
    if (!/\.m3u8(?:$|[?#])/i.test(src) || native) el.setAttribute('src', src);
    else
      void import('hls.js')
        .then(({ default: Hls }) => {
          if (cancelled) return;
          if (!Hls.isSupported()) return fail();
          const hls = new Hls(hlsBuffer('lesson'));
          destroy = releaseHlsWhenIdle(el, hls);
          hls.on(Hls.Events.ERROR, (_, data) => {
            if (data.fatal) fail();
          });
          hls.loadSource(src);
          hls.attachMedia(el);
        })
        .catch(fail);
    return () => {
      cancelled = true;
      el.removeEventListener('error', fail);
      stop();
      destroy?.();
      releaseMedia(el);
    };
  }, [src, video]);
  return src;
}

export function LegacyVideoPreview({ videoUrl }: { videoUrl: string }) {
  const { pick } = useI18n();
  const video = useRef<HTMLVideoElement>(null);
  const src = useVideoSource(video, videoUrl);
  if (!src)
    return (
      <Alert
        showIcon
        type="warning"
        message={pick([
          '课时视频加载失败，请刷新视频状态后重试。',
          'Could not load the video. Refresh its status and retry.',
        ])}
      />
    );
  return (
    <video
      ref={video}
      className="cw-video"
      controls
      playsInline
      preload="metadata"
      aria-label={pick(['课时视频', 'Lesson video'])}
    />
  );
}

function Quiz({ quiz, done, action }: { quiz: TimelineQuizCue; done: () => void; action: string }) {
  const { pick } = useI18n();
  const [option, setOption] = useState<number>();
  const [checked, setChecked] = useState(false);
  const correct = option === quiz.correctIndex;
  return (
    <div className="xm-tl-stack xm-tl-quiz">
      <Typography.Text strong>
        {quiz.label} · {quiz.question}
      </Typography.Text>
      <Radio.Group
        value={option}
        disabled={checked && correct}
        onChange={(e) => {
          setOption(e.target.value);
          setChecked(false);
        }}
        aria-label={quiz.question}
      >
        {quiz.options.map((value, i) => (
          <Radio key={i} value={i}>
            {value}
          </Radio>
        ))}
      </Radio.Group>
      {checked ? (
        <>
          <Alert
            showIcon
            type={correct ? 'success' : 'warning'}
            message={
              correct
                ? pick(['回答正确', 'Correct'])
                : pick(['再想想，请重新选择', 'Try another answer'])
            }
            description={quiz.explanation}
          />
          {correct && (
            <Button type="primary" onClick={done}>
              {action}
            </Button>
          )}
        </>
      ) : (
        <Button type="primary" disabled={option === undefined} onClick={() => setChecked(true)}>
          {pick(['核对答案', 'Check answer'])}
        </Button>
      )}
    </div>
  );
}

type Props = {
  ref: Ref<PreviewControls>;
  lesson: Row;
  timeline?: TimelineV1;
  cues: Row[];
  videoUrl?: string;
  onDuration: (durationMs: number) => void;
  durationMs: number;
  onCueSelect?: (index: number) => void;
};

// 预览只读本地草稿，答题和进度都留在组件内。
export function Timeline3DPreview({
  ref,
  lesson,
  timeline,
  cues,
  videoUrl,
  durationMs,
  onDuration,
  onCueSelect,
}: Props) {
  const { pick, locale } = useI18n();
  const isVideo = isVideoLesson(lesson.kind);
  const video = useRef<HTMLVideoElement>(null);
  const src = useVideoSource(video, isVideo ? videoUrl : undefined);
  const cueOnly = !timeline && !isVideo;
  const stage = useRef<HTMLDivElement>(null);
  const controller = useRef<AnyStage | null>(null);
  const [stageError, setStageError] = useState<TimelineV1>();
  const mode = timeline ? stageModeOf(timeline, lesson.kind) : 'avatar';
  const bpm = timeline?.bpm ?? 80;
  const quizzes = useMemo(() => parseQuizCues(cues), [cues]);
  const tips = useMemo(() => parseTextCues(cues), [cues]);
  const limit =
    timelineEndMs(lesson, timeline, durationMs) ||
    cues.reduce(
      (end, cue) => Math.max(end, (Number(cue.atMs) || 0) + (Number(cue.durationMs) || 4000)),
      0,
    ) ||
    10000;
  const [playing, setPlaying] = useState(false);
  const following = useRef<string | null>(null);
  const running = useRef(false);
  const [playError, setPlayError] = useState(false);
  const playhead = useRef(0);
  const [position, setPosition] = useState(0);
  const shown = Math.min(limit, position);
  const beat = toBeat(shown, bpm);
  const item = timeline?.sheet.beats[Math.floor(beat)];
  const narration = timeline ? activeNarrationAt(timeline.narration, beat, locale) : '';
  const tip = activeTextCueAt(tips, shown);
  const [answered, setAnswered] = useState(new Set<string>());
  const [attempt, setAttempt] = useState(0);
  const [previousCues, setPreviousCues] = useState(cues);
  if (previousCues !== cues) {
    setPreviousCues(cues);
    setAnswered(new Set());
    setPlaying(false);
  }
  const quiz = nextQuizCue(quizzes, cueOnly ? Infinity : shown, answered);
  if (quiz && playing) setPlaying(false);
  const finished = shown >= limit;

  useEffect(() => {
    running.current = playing;
    const panel = controller.current;
    if (panel && 'setPlaying' in panel) panel.setPlaying(playing);
  }, [playing]);

  useEffect(() => {
    const el = stage.current;
    if (!el || !timeline || isVideo) return;
    let cancelled = false;
    const lost = () => {
      if (!cancelled) {
        setStageError(timeline);
        controller.current?.dispose();
        controller.current = null;
      }
    };
    el.addEventListener('webglcontextlost', lost, true);
    const timer = setTimeout(() => {
      void import('@xmarching/timeline/stage3d')
        .then((mod) => {
          if (cancelled) return;
          el.replaceChildren();
          controller.current =
            mode === 'drill'
              ? mod.createDrillStage(
                  el,
                  timeline,
                  () => {
                    following.current = null;
                  },
                  (index) => {
                    const panel = controller.current;
                    if (panel && 'setMySpot' in panel) {
                      following.current = timeline.performers[index]?.id ?? null;
                      panel.setMySpot(index, timeline.performers[index]?.id);
                      panel.setCamera('me');
                    }
                  },
                )
              : mod.createAvatarStage(el, timeline);
          const panel = controller.current;
          if ('setPlaying' in panel) {
            panel.setPlaying(running.current);
            const index = timeline.performers.findIndex((p) => p.id === following.current);
            if (index >= 0) {
              panel.setMySpot(index, timeline.performers[index].id);
              panel.setCamera('me');
            } else following.current = null;
          } else following.current = null;
          panel.setBeat(toBeat(playhead.current, bpm));
        })
        .catch(() => {
          if (!cancelled) setStageError(timeline);
        });
    }, 350);
    return () => {
      cancelled = true;
      el.removeEventListener('webglcontextlost', lost, true);
      clearTimeout(timer);
      controller.current?.dispose();
      controller.current = null;
    };
  }, [timeline, mode, bpm, isVideo]);

  useEffect(() => {
    const el = video.current;
    if (!playing) {
      el?.pause();
      return;
    }
    let raf = 0;
    let cancelled = false;
    if (el)
      void el.play().catch(() => {
        if (!cancelled) {
          setPlaying(false);
          setPlayError(true);
        }
      });
    let last = performance.now(),
      sync = last;
    const step = (now: number) => {
      const next = el ? el.currentTime * 1000 : playhead.current + Math.min(100, now - last);
      last = now;
      const due = nextQuizCue(quizzes, next, answered);
      const stop = !!due || next >= limit || !!el?.ended;
      playhead.current = Math.min(limit, next);
      controller.current?.setBeat(toBeat(playhead.current, bpm));
      if (stop || now - sync >= 60) {
        sync = now;
        setPosition(playhead.current);
      }
      if (stop) {
        el?.pause();
        setPlaying(false);
      } else raf = requestAnimationFrame(step);
    };
    raf = requestAnimationFrame(step);
    return () => {
      cancelled = true;
      cancelAnimationFrame(raf);
      el?.pause();
    };
  }, [playing, quizzes, answered, bpm, limit, video, src]);

  function seek(ms: number) {
    const next = Math.max(0, Math.min(ms, limit));
    setPlaying(false);
    const el = video.current;
    if (el) {
      el.pause();
      if (el.readyState) el.currentTime = next / 1000;
    }
    playhead.current = next;
    setPosition(next);
    controller.current?.setBeat(toBeat(next, bpm));
    setAnswered(
      new Set(quizzes.filter((q) => q.atMs < next && answered.has(q.id)).map((q) => q.id)),
    );
  }
  useImperativeHandle(ref, () => ({
    seek,
    stamp() {
      const el = video.current;
      const ms = el?.readyState ? el.currentTime * 1000 : playhead.current;
      seek(ms);
      return Math.round(ms);
    },
  }));

  return (
    <Card size="small" className="xm-tl-preview" title={pick(['学员视角试播', 'Learner preview'])}>
      <div className="xm-tl-stack">
        {isVideo ? (
          src ? (
            <video
              ref={video}
              preload="metadata"
              onPause={() => setPlaying(false)}
              playsInline
              aria-label={pick(['课时视频', 'Lesson video'])}
              onLoadedMetadata={(e) => {
                const el = e.currentTarget;
                if (Number.isFinite(el.duration) && el.duration > 0) {
                  onDuration(el.duration * 1000);
                  el.currentTime = Math.min(playhead.current / 1000, el.duration);
                }
              }}
            />
          ) : (
            <Alert
              type={videoUrl ? 'warning' : 'info'}
              showIcon
              message={
                videoUrl
                  ? pick([
                      '视频加载失败，仍可按时间模拟试播。',
                      'Video unavailable. You can still simulate playback.',
                    ])
                  : pick([
                      '未连接视频，当前按时间模拟试播。',
                      'No video connected. Simulating playback.',
                    ])
              }
            />
          )
        ) : (
          timeline && (
            <>
              <div ref={stage} className="xm-tl-stage" />
              {stageError === timeline ? (
                <Alert
                  type="warning"
                  message={pick([
                    '无法加载 3D 舞台，仍可试播互动。',
                    '3D unavailable. You can still preview interactions.',
                  ])}
                />
              ) : (
                <Space wrap>
                  <Typography.Text type="secondary">
                    {mode === 'drill'
                      ? pick(['队形 · 点选队员跟随', 'Formation · Pick a member to follow'])
                      : stageLabel(stageRole(timeline.avatar), locale) +
                        ' · ' +
                        pick(['拖动旋转', 'Drag to orbit'])}
                  </Typography.Text>
                  <Dropdown
                    trigger={['click']}
                    menu={{
                      items: [
                        {
                          key: 'home',
                          label:
                            mode === 'drill' ? pick(['看台', 'Stands']) : pick(['正面', 'Front']),
                        },
                        { key: 'side', label: pick(['侧面', 'Side']) },
                        { key: 'top', label: pick(['俯视', 'Top']) },
                        ...(mode === 'avatar'
                          ? [
                              { key: 'angle', label: pick(['斜侧', 'Angle']) },
                              { key: 'mirror', label: pick(['镜像', 'Mirror']) },
                              { key: 'story', label: pick(['跟随课件', 'Scripted camera']) },
                            ]
                          : []),
                      ],
                      onClick: ({ key }) => {
                        const panel = controller.current;
                        if (!panel) return;
                        if ('setMySpot' in panel) {
                          following.current = null;
                          panel.setMySpot(null);
                          panel.setCamera(key === 'top' || key === 'side' ? key : 'stands');
                        } else {
                          panel.setCamera(
                            key === 'top' ||
                              key === 'side' ||
                              key === 'angle' ||
                              key === 'mirror' ||
                              key === 'story'
                              ? key
                              : 'front',
                          );
                        }
                      },
                    }}
                  >
                    <Button size="small">{pick(['切换视角', 'Camera'])}</Button>
                  </Dropdown>
                </Space>
              )}
            </>
          )
        )}
        {item && (
          <Typography.Text strong>
            {String(item.title)} · {item.count} / {item.counts}
          </Typography.Text>
        )}
        {narration && <Typography.Text>{String(narration)}</Typography.Text>}
        {cueOnly && tips.map((c) => <Alert key={c.id} type="info" showIcon message={c.text} />)}
        {!cueOnly && tip && (
          <Alert
            showIcon
            type="info"
            message={tip.label || tip.text}
            description={tip.text !== tip.label && tip.label ? tip.text : undefined}
          />
        )}
        {cueOnly && !tips.length && !quizzes.length && (
          <Typography.Text type="secondary">
            {pick(['添加拍段或互动点后即可试播。', 'Add a segment or cue to preview the lesson.'])}
          </Typography.Text>
        )}
        <Space wrap>
          {!cueOnly && (
            <Button
              type="primary"
              disabled={!!quiz}
              icon={playing ? <PauseCircleOutlined /> : <PlayCircleOutlined />}
              onClick={() => {
                setPlayError(false);
                if (finished) seek(0);
                setPlaying(!playing);
              }}
            >
              {playing
                ? pick(['暂停', 'Pause'])
                : finished
                  ? pick(['重播', 'Replay'])
                  : pick(['播放', 'Play'])}
            </Button>
          )}
          {(!cueOnly || quizzes.length > 0) && (
            <Button
              icon={<RedoOutlined />}
              onClick={() => {
                seek(0);
                setAttempt((n) => n + 1);
              }}
            >
              {pick(['从头试答', 'Reset'])}
            </Button>
          )}
          {!cueOnly && (
            <Typography.Text>
              {(shown / 1000).toFixed(2)} / {(limit / 1000).toFixed(2)} s
              {timeline ? ' · ' + beat.toFixed(2) + ' ' + pick(['拍', 'beats']) : ''}
            </Typography.Text>
          )}
          {quizzes.length > 0 && (
            <Typography.Text>
              {pick(['答对', 'Correct'])} {answered.size} / {quizzes.length}
            </Typography.Text>
          )}
        </Space>
        {playError && (
          <Alert
            type="warning"
            message={pick(['未能播放视频，请重新播放。', 'Playback failed. Press play to retry.'])}
          />
        )}
        {!cueOnly && (
          <div className="xm-tl-scrub">
            <Slider
              min={0}
              max={limit}
              step={1}
              value={shown}
              onChange={seek}
              aria-label={pick(['预览进度', 'Preview progress'])}
              tooltip={{ formatter: (v) => ((v ?? 0) / 1000).toFixed(3) + ' s' }}
            />
            {cues.length > 0 && (
              <div className="xm-tl-marks">
                {cues.map((c, i) => {
                  const ms = Number(c.atMs) || 0;
                  const name =
                    (ms / 1000).toFixed(2) +
                    's · ' +
                    String(field(c, 'question') || c.label || field(c, 'text') || c.kind);
                  return (
                    <button
                      type="button"
                      key={i}
                      title={name}
                      aria-label={name}
                      onClick={() => {
                        seek(ms);
                        onCueSelect?.(i);
                      }}
                      data-quiz={c.kind === 'QUIZ'}
                      style={{
                        left: Math.min(100, Math.max(0, (100 * ms) / limit)) + '%',
                      }}
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        )}
        {quiz && (
          <Quiz
            key={attempt + JSON.stringify(quiz)}
            quiz={quiz}
            action={
              cueOnly
                ? answered.size + 1 === quizzes.length
                  ? pick(['查看结果', 'Results'])
                  : pick(['下一题', 'Next'])
                : pick(['继续试播', 'Continue'])
            }
            done={() => {
              setAnswered(new Set([...answered, quiz.id]));
              setPlaying(!cueOnly && !finished);
            }}
          />
        )}
      </div>
    </Card>
  );
}
