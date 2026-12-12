// Stereo scope + VU meters for REEL. One MediaElementSource, two analysers.

export class SoundScope {
  constructor(canvas, vuL, vuR) {
    this.canvas = canvas;
    this.ctx2d = canvas ? canvas.getContext('2d') : null;
    this.vuL = vuL;
    this.vuR = vuR;
    this.audio = null;
    this.source = null;
    this.analyserL = null;
    this.analyserR = null;
    this.dataL = null;
    this.dataR = null;
    this.vals = [0, 0];
    this.peaks = [0, 0];
    this.ready = false;
    this.failed = false;
    this.idlePainted = false;
    this.paintIdle();
  }

  ensure(video) {
    if (this.ready || this.failed || !video) return this.ready;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) { this.failed = true; return false; }
    try {
      const audio = new AC();
      const source = audio.createMediaElementSource(video);
      const splitter = audio.createChannelSplitter(2);
      const analyserL = audio.createAnalyser();
      const analyserR = audio.createAnalyser();
      analyserL.fftSize = 1024;
      analyserR.fftSize = 1024;
      analyserL.smoothingTimeConstant = 0.7;
      analyserR.smoothingTimeConstant = 0.7;
      source.connect(audio.destination);
      source.connect(splitter);
      splitter.connect(analyserL, 0);
      splitter.connect(analyserR, 1);
      this.audio = audio;
      this.source = source;
      this.analyserL = analyserL;
      this.analyserR = analyserR;
      this.dataL = new Uint8Array(analyserL.fftSize);
      this.dataR = new Uint8Array(analyserR.fftSize);
      this.ready = true;
      return true;
    } catch (err) {
      console.warn('REEL: audio scope unavailable', err);
      this.failed = true;
      return false;
    }
  }

  resume() {
    if (this.audio && this.audio.state === 'suspended') this.audio.resume().catch(() => {});
  }

  rms(data) {
    let sum = 0;
    for (let i = 0; i < data.length; i += 2) {
      const v = (data[i] - 128) / 128;
      sum += v * v;
    }
    return Math.sqrt(sum / (data.length / 2));
  }

  draw(playing) {
    if (!this.ready) {
      this.paintIdle();
      return;
    }
    const { analyserL, analyserR, dataL, dataR } = this;
    if (!analyserL || !analyserR) return;
    analyserL.getByteTimeDomainData(dataL);
    analyserR.getByteTimeDomainData(dataR);
    const rmsL = this.rms(dataL);
    const rmsR = this.rms(dataR);
    const targetL = playing ? Math.min(1, rmsL * 4.4) : 0;
    const targetR = playing ? Math.min(1, rmsR * 4.4) : 0;
    this.vals[0] += (targetL - this.vals[0]) * 0.28;
    this.vals[1] += (targetR - this.vals[1]) * 0.28;
    this.peaks[0] = Math.max(this.vals[0], this.peaks[0] * 0.965);
    this.peaks[1] = Math.max(this.vals[1], this.peaks[1] * 0.965);
    if (this.vuL) this.vuL.style.height = `${Math.round(this.vals[0] * 100)}%`;
    if (this.vuR) this.vuR.style.height = `${Math.round(this.vals[1] * 100)}%`;
    this.paint(dataL, playing);
  }

  paintGrid(g) {
    const w = this.canvas.width;
    const h = this.canvas.height;
    g.fillStyle = '#0c0c0a';
    g.fillRect(0, 0, w, h);
    g.strokeStyle = 'rgba(199, 187, 163, 0.14)';
    g.lineWidth = 1;
    for (let x = 0; x <= w; x += w / 12) {
      g.beginPath(); g.moveTo(x + 0.5, 0); g.lineTo(x + 0.5, h); g.stroke();
    }
    for (let y = 0; y <= h; y += h / 4) {
      g.beginPath(); g.moveTo(0, y + 0.5); g.lineTo(w, y + 0.5); g.stroke();
    }
  }

  paintIdle() {
    if (this.idlePainted || !this.canvas) return;
    const g = this.ctx2d;
    if (!g) return;
    this.paintGrid(g);
    g.strokeStyle = 'rgba(199, 187, 163, 0.35)';
    g.lineWidth = 1;
    g.beginPath();
    g.moveTo(0, this.canvas.height / 2 + 0.5);
    g.lineTo(this.canvas.width, this.canvas.height / 2 + 0.5);
    g.stroke();
    this.idlePainted = true;
  }

  paint(data, playing) {
    const canvas = this.canvas;
    if (!canvas) return;
    const g = this.ctx2d;
    const w = canvas.width;
    const h = canvas.height;
    g.clearRect(0, 0, w, h);
    this.paintGrid(g);
    g.strokeStyle = playing ? '#d4573a' : '#5d574a';
    g.lineWidth = 2;
    g.beginPath();
    const step = Math.max(1, Math.floor(data.length / w));
    for (let x = 0; x < w; x++) {
      const v = data[Math.min(data.length - 1, x * step)] / 128;
      const y = h / 2 + (v - 1) * (h * 0.38);
      if (x === 0) g.moveTo(x, y); else g.lineTo(x, y);
    }
    g.stroke();
    if (this.vals[0] > 0.92) {
      g.fillStyle = 'rgba(212, 87, 58, 0.85)';
      g.fillRect(w - 7, 4, 3, 6);
    }
  }
}
