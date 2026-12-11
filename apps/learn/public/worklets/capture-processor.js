/* global AudioWorkletProcessor, registerProcessor */
// xm-capture：把麦克风单声道攒满 2048 帧后整块发回主线程（零拷贝转移）。
// frame 是这一块第一帧的帧号（从 0 起数，对应 currentFrame），主线程按它拼连续数组，缺口补 0。
// 收到 'stop' 先把剩余不足一整块的尾巴发完，再发一条 { done: true } 让主线程收尾。
class XmCaptureProcessor extends AudioWorkletProcessor {
  constructor() {
    super();
    this.buffer = new Float32Array(2048);
    this.offset = 0;
    this.startFrame = 0;
    this.stopped = false;
    this.port.onmessage = (event) => {
      if (event.data === 'stop' && !this.stopped) {
        this.stopped = true;
        this.flush();
        this.port.postMessage({ done: true });
      }
    };
  }

  flush() {
    if (this.offset === 0) return;
    const samples = this.buffer.slice(0, this.offset);
    this.port.postMessage({ frame: this.startFrame, samples }, [samples.buffer]);
    this.startFrame += this.offset;
    this.offset = 0;
  }

  process(inputs) {
    if (this.stopped) return false;
    const input = inputs[0];
    const channel = input && input[0] ? input[0] : null;
    const frames = channel ? channel.length : 128;
    for (let i = 0; i < frames; i += 1) {
      this.buffer[this.offset] = channel ? channel[i] : 0;
      this.offset += 1;
      if (this.offset === 2048) {
        const samples = this.buffer.slice();
        this.port.postMessage({ frame: this.startFrame, samples }, [samples.buffer]);
        this.startFrame += 2048;
        this.offset = 0;
      }
    }
    return true;
  }
}

registerProcessor('xm-capture', XmCaptureProcessor);
