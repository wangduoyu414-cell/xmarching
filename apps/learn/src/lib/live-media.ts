import type { LiveJoin } from './live';

export type MediaState = 'idle' | 'connecting' | 'connected' | 'closed' | 'error';
export interface RemoteVideo {
  userId: string;
  streamType: 'main' | 'sub';
}
export interface MediaEvents {
  available(video: RemoteVideo): void;
  unavailable(video: RemoteVideo): void;
  fatal(): void;
  autoplay(resume: () => Promise<void>): void;
}
/** Small port around the official SDK; tests inject a client without loading it. */
export interface LiveMediaClient {
  enter(ticket: LiveJoin): Promise<void>;
  subscribe(events: MediaEvents): () => void;
  startAudio(): Promise<void>;
  stopAudio(): Promise<void>;
  startVideo(view: HTMLElement): Promise<void>;
  stopVideo(): Promise<void>;
  startRemote(video: RemoteVideo, view: HTMLElement): Promise<void>;
  stopRemote(video: RemoteVideo): Promise<void>;
  releaseTracks(kind?: 'audio' | 'video'): void;
  exit(): Promise<void>;
  destroy(): void;
}
export interface MediaView {
  state(value: MediaState): void;
  devices(audio: boolean, video: boolean): void;
  error(message: string): void;
  autoplay(resume: (() => Promise<void>) | null): void;
  remote(video: RemoteVideo): { element: HTMLElement; remove(): void };
}
const remoteKey = (video: RemoteVideo) => video.userId + ':' + video.streamType;
/** SDK cleanup must finish even if permission prompts or transport operations never settle. */
async function settleCleanup(action: () => Promise<unknown>) {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    await Promise.race([
      Promise.resolve().then(action),
      new Promise<void>((resolve) => {
        timer = setTimeout(resolve, 1500);
      }),
    ]);
  } catch {
    /* credentials and raw SDK errors are never logged */
  } finally {
    clearTimeout(timer);
  }
}

export function usableMediaTicket(ticket: LiveJoin, now = Date.now()) {
  return (
    ticket.provider === 'TRTC' &&
    !!ticket.sdkAppId &&
    /^\d+$/.test(ticket.sdkAppId) &&
    Number(ticket.sdkAppId) > 0 &&
    Number.isSafeInteger(Number(ticket.sdkAppId)) &&
    !!ticket.roomId &&
    /^[A-Za-z0-9_-]{1,64}$/.test(ticket.roomId) &&
    /^[A-Za-z0-9_-]{1,32}$/.test(ticket.userId) &&
    !!ticket.userSig &&
    !!ticket.privateMapKey &&
    ['HOST', 'ASSISTANT', 'GUEST', 'VIEWER'].includes(ticket.role) &&
    !!ticket.expiresAt &&
    Date.parse(ticket.expiresAt) > now
  );
}

export class LiveMediaSession {
  private client?: LiveMediaClient;
  private closed = false;
  private connected = false;
  private audioOn = false;
  private videoOn = false;
  private audioWanted = false;
  private videoWanted = false;
  private allowed: boolean;
  private queue: Promise<unknown> = Promise.resolve();
  private cleanup?: Promise<void>;
  private clientCleanup?: Promise<void>;
  private unsubscribe?: () => void;
  private expiry?: ReturnType<typeof setTimeout>;
  private remotes = new Map<string, { element: HTMLElement; remove(): void }>();
  constructor(
    private readonly ticket: LiveJoin,
    private readonly enabled: boolean,
    private readonly load: () => Promise<LiveMediaClient>,
    private readonly view: MediaView,
    canPublish: boolean,
  ) {
    this.allowed = canPublish && ticket.role !== 'VIEWER';
  }

  /** Explicit click only. No import, room entry or device capture happens in the constructor. */
  connect() {
    if (!this.enabled || this.closed || this.client || !usableMediaTicket(this.ticket))
      return Promise.reject(new Error('音视频未开放或入场票据已过期，请刷新票据。'));
    this.view.state('connecting');
    return this.run(async () => {
      if (this.client) return;
      this.client = await this.load();
      if (this.closed) return this.finishClient();
      if (!usableMediaTicket(this.ticket)) throw new Error('Expired ticket');
      this.unsubscribe = this.client.subscribe({
        available: (video) => {
          if (this.closed) return;
          const key = remoteKey(video);
          if (this.remotes.has(key)) return;
          const element = this.view.remote(video);
          this.remotes.set(key, element);
          void this.client!.startRemote(video, element.element)
            .then(async () => {
              if (this.closed) await settleCleanup(() => this.client!.stopRemote(video));
            })
            .catch(() => {
              if (!this.closed) this.view.error('远端画面暂不可用，仍可使用同步课件。');
              element.remove();
              if (this.remotes.get(key) === element) this.remotes.delete(key);
            });
        },
        unavailable: (video) => {
          this.remotes.get(remoteKey(video))?.remove();
          this.remotes.delete(remoteKey(video));
          void settleCleanup(async () => {
            await this.client?.stopRemote(video);
          });
        },
        fatal: () => this.fail('音视频连接已中断或被移出，请刷新入场票据后重试。'),
        autoplay: (resume) => {
          if (!this.closed) this.view.autoplay(resume);
        },
      });
      await this.client.enter(this.ticket);
      if (this.closed) {
        this.releaseTracks();
        await settleCleanup(() => this.client!.exit());
        return;
      }
      this.connected = true;
      this.view.state('connected');
      this.expiry = setTimeout(
        () => this.fail('入场票据已到期，音视频已停止。请刷新票据重新连接。'),
        Math.max(0, Date.parse(this.ticket.expiresAt!) - Date.now()),
      );
    }).catch(() => {
      const message = '音视频连接失败，可继续使用同步课件。请刷新票据后重试。';
      this.fail(message);
      throw new Error(message);
    });
  }
  private run(action: () => Promise<void>) {
    const pending = this.queue.then(async () => {
      if (!this.closed) await action();
    });
    this.queue = pending.catch(() => {});
    return pending;
  }
  private fail(message: string) {
    if (this.closed) return;
    this.view.error(message);
    this.view.state('error');
    void this.dispose(false);
  }
  setCanPublish(value: boolean) {
    this.allowed = value && this.ticket.role !== 'VIEWER';
    if (!this.allowed) {
      this.releaseTracks();
      this.audioWanted = this.videoWanted = false;
      this.audioOn = this.videoOn = false;
      this.view.devices(false, false);
      if (this.client) {
        void settleCleanup(() => this.client!.stopAudio());
        void settleCleanup(() => this.client!.stopVideo());
      }
    }
  }
  audio(enabled: boolean) {
    this.audioWanted = enabled;
    if (!enabled) {
      this.releaseTracks('audio');
      this.audioOn = false;
      if (!this.closed) this.view.devices(false, this.videoOn);
      return this.client ? settleCleanup(() => this.client!.stopAudio()) : Promise.resolve();
    }
    return this.run(async () => {
      if (!this.client || !this.connected || !this.audioWanted || !this.allowed) return;
      try {
        if (enabled) await this.client.startAudio();
        else await this.client.stopAudio();
        this.audioOn = enabled;
      } catch {
        this.audioOn = false;
        await settleCleanup(() => this.client!.stopAudio());
        if (!this.closed) this.view.error('麦克风未开启。请检查浏览器权限或继续使用文字互动。');
      } finally {
        if (this.closed || !this.allowed || !this.audioWanted) {
          this.releaseTracks('audio');
          await settleCleanup(() => this.client!.stopAudio());
          this.audioOn = false;
        }
      }
      if (!this.closed) this.view.devices(this.audioOn, this.videoOn);
    });
  }
  video(enabled: boolean, element?: HTMLElement) {
    this.videoWanted = enabled;
    if (!enabled) {
      this.releaseTracks('video');
      this.videoOn = false;
      if (!this.closed) this.view.devices(this.audioOn, false);
      return this.client ? settleCleanup(() => this.client!.stopVideo()) : Promise.resolve();
    }
    return this.run(async () => {
      if (!this.client || !this.connected || !this.videoWanted || !this.allowed || !element) return;
      try {
        if (enabled) await this.client.startVideo(element!);
        else await this.client.stopVideo();
        this.videoOn = enabled;
      } catch {
        this.videoOn = false;
        await settleCleanup(() => this.client!.stopVideo());
        if (!this.closed) this.view.error('摄像头未开启。请检查浏览器权限或继续使用同步课件。');
      } finally {
        if (this.closed || !this.allowed || !this.videoWanted) {
          this.releaseTracks('video');
          await settleCleanup(() => this.client!.stopVideo());
          this.videoOn = false;
        }
      }
      if (!this.closed) this.view.devices(this.audioOn, this.videoOn);
    });
  }
  private releaseTracks(kind?: 'audio' | 'video') {
    try {
      this.client?.releaseTracks(kind);
    } catch {
      /* best-effort native track release */
    }
  }
  private finishClient() {
    if (!this.client) return Promise.resolve();
    if (this.clientCleanup) return this.clientCleanup;
    const client = this.client;
    this.clientCleanup = (async () => {
      try {
        await Promise.all([
          settleCleanup(() => client.stopAudio()),
          settleCleanup(() => client.stopVideo()),
        ]);
        this.releaseTracks();
        await settleCleanup(() => client.exit());
      } finally {
        this.releaseTracks();
        try {
          client.destroy();
        } catch {
          /* native tracks were already stopped */
        }
      }
    })();
    return this.clientCleanup;
  }
  /** Stop existing native tracks synchronously; late capture completion releases them again. */
  dispose(updateState = true) {
    if (this.cleanup) return this.cleanup;
    this.closed = true;
    this.connected = false;
    this.releaseTracks();
    clearTimeout(this.expiry);
    this.unsubscribe?.();
    this.view.autoplay(null);
    if (updateState) this.view.state('closed');
    this.view.devices(false, false);
    for (const remote of this.remotes.values()) remote.remove();
    this.remotes.clear();
    this.cleanup = this.finishClient();
    return this.cleanup;
  }
}
