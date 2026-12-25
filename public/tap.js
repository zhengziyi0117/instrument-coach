// 把麦克风的声音攒成一小段一小段，交给主线程
registerProcessor('tap', class extends AudioWorkletProcessor {
  buf = new Float32Array(1024)
  n = 0
  process([[x]]) {
    if (x) {
      this.buf.set(x, this.n)
      this.n += x.length
      if (this.n === 1024) {
        this.port.postMessage(this.buf)
        this.n = 0
      }
    }
    return true
  }
})
