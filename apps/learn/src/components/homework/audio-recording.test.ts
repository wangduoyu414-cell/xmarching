import { describe, expect, it } from 'vitest';
import { baseType } from '../../lib/homework';
import { audioOptions } from '../../lib/media-budget';
import { submissionLifetime } from '../../lib/submission-attempt';
import { commentEditorState, reviewCommentAttempt } from '../teach/review-comment';
import { audioTake, recordingHint, voiceCommentState } from './audio-recording';

describe('教师点评录音与学员录音', () => {
  it.each(['asking', 'recording', 'finishing'] as const)(
    '%s 阶段即使文字有效也禁止保存、评分和重新定位',
    (state) => {
      const body = '第三拍抬头';
      const { hint, ready } = voiceCommentState(state, body, null);
      expect(hint).toBeTruthy();
      expect(ready).toBe(false);
      expect(voiceCommentState(state, body, new Blob(['旧录音'])).ready).toBe(false);
      for (const startMs of [null, 0]) {
        const editor = commentEditorState({
          body,
          startMs,
          voice: null,
          tags: [],
          plainOpen: Boolean(hint),
          saving: false,
          unconfirmed: false,
          allowPlain: false,
        });
        expect(editor).toMatchObject({
          drafting: true,
          showComposer: true,
          canLocate: false,
          locked: false,
        });
      }
    },
  );

  it.each(['voice', 'music'] as const)(
    '%s 录音在结束事件合并最后一段，成品可交给原上传表单',
    async (kind) => {
      const options = audioOptions('audio/webm;codecs=opus', kind);
      const take = audioTake(options.mimeType);
      take.append(new Blob(['前段']));
      take.append(new Blob());
      expect(voiceCommentState('finishing', '有文字', null).ready).toBe(false);
      take.append(new Blob(['尾段']));
      const completed = take.finish()!;
      expect(await completed.text()).toBe('前段尾段');
      expect(take.finish()).toBeNull();
      expect(baseType(completed.type)).toBe('audio/webm');
      expect(options.audioBitsPerSecond).toBe(kind === 'voice' ? 96000 : 192000);
      expect(voiceCommentState('idle', '', completed).ready).toBe(true);
      const form = new FormData();
      form.append('file', completed, kind === 'voice' ? 'review.webm' : 'homework.webm');
      expect(await (form.get('file') as File).text()).toBe('前段尾段');
    },
  );

  it('授权拒绝、主动取消、设备异常、断网中止后可编辑原有文字，空录音不可提交', () => {
    const empty = audioTake('audio/mp4');
    empty.append(new Blob());
    expect(empty.finish()).toBeNull();
    for (const state of ['idle', 'denied', 'unsupported', 'failed', 'stopped'] as const) {
      expect(recordingHint(state)).toBeNull();
      expect(voiceCommentState(state, '继续写点评', null).ready).toBe(true);
      expect(voiceCommentState(state, ' ', new Blob()).ready).toBe(false);
    }
  });

  it('离线或退出时取消未完成的录音，恢复后迟到的数据不进入新录音', async () => {
    const lifetime = submissionLifetime();
    const old = lifetime.signal();
    const previous = audioTake('audio/mp4');
    old.addEventListener('abort', previous.cancel);
    previous.append(new Blob(['未停录']));
    lifetime.stop();
    lifetime.start();
    const current = audioTake('audio/mp4');
    previous.append(new Blob(['旧尾段']));
    current.append(new Blob(['新录音']));
    expect(previous.finish()).toBeNull();
    expect(await current.finish()!.text()).toBe('新录音');
    expect(old.aborted).toBe(true);
    expect(lifetime.signal().aborted).toBe(false);
  });

  it('重录成品只交出一次，断点核对仍保留原文件和键', async () => {
    const lifetime = submissionLifetime();
    const old = audioTake('audio/webm');
    old.append(new Blob(['旧稿']));
    old.cancel();
    const current = audioTake('audio/webm');
    current.append(new Blob(['重录']));
    const voice = current.finish()!;
    const comment = voiceCommentState('idle', '文字', voice);
    expect(comment.ready).toBe(true);
    const attempt = reviewCommentAttempt();
    const files = new FormData();
    const sent: string[] = [];
    const write = (first: boolean) => {
      const signal = lifetime.signal();
      return attempt.submit({
        signal,
        verify: async () => signal.throwIfAborted(),
        prepare: first
          ? async () => {
              files.append('file', voice, 'review.webm');
              return { body: '文字', audioFileId: crypto.randomUUID().slice(0, 26) };
            }
          : undefined,
        send: async (body, key) => {
          sent.push(JSON.stringify({ body, key }));
          if (first) lifetime.stop();
          signal.throwIfAborted();
        },
      });
    };
    await expect(write(true)).rejects.toMatchObject({ name: 'AbortError' });
    lifetime.start();
    await expect(write(false)).resolves.toBe(true);
    expect(sent).toEqual([sent[0], sent[0]]);
    expect(files.getAll('file')).toHaveLength(1);
    expect(await (files.get('file') as File).text()).toBe('重录');
  });
});
