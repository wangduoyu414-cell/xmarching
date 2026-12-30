export type AudioRecorderState =
  'idle' | 'asking' | 'recording' | 'finishing' | 'denied' | 'unsupported' | 'stopped' | 'failed';

export function recordingHint(state: AudioRecorderState) {
  switch (state) {
    case 'asking':
      return '请等待麦克风授权，或取消录音后保存。';
    case 'recording':
      return '请先停止录音，试听后再保存点评。';
    case 'finishing':
      return '正在生成录音，完成后即可保存点评。';
    default:
      return null;
  }
}

export function voiceCommentState(state: AudioRecorderState, body: string, voice: Blob | null) {
  const hint = recordingHint(state);
  return { hint, ready: !hint && Boolean(body.trim() || voice?.size) };
}

// 停止后仍会收到最后一段数据。只在 onstop 合并，取消后丢弃迟到的分段。
export function audioTake(type: string) {
  const chunks: Blob[] = [];
  let closed = false;
  function cancel() {
    closed = true;
    chunks.length = 0;
  }
  return {
    append(chunk: Blob) {
      if (!closed && chunk.size) chunks.push(chunk);
    },
    finish() {
      const file = chunks.length ? new Blob(chunks, { type }) : null;
      cancel();
      return file;
    },
    cancel,
  };
}
