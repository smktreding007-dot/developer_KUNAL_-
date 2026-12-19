// Exact asset URLs and film engine for Ember & Bun

export const ASSETS = {
  clipA:
    'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261212_185835_f1253cbc-996a-490c-905d-677c6da14425.mp4',
  clipB:
    'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261212_185836_305ff7ff-0eaa-40a9-8ebd-80013923a8f3.mp4',
  clipC:
    'https://d8j0ntlcm91z4.cloudfront.net/user_38xzZboKViGWJOttwIXH07lWA1P/hf_20261212_185838_789c527a-dfa7-4c0e-b4c7-0dfcd9f9d5cc.mp4',
  startStill:
    'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261212_185633_233ef90f-8e7e-4053-b048-5912caa9ab42.png&w=1920&q=85',
  plate:
    'https://images.higgs.ai/?default=1&output=webp&url=https%3A%2F%2Fd8j0ntlcm91z4.cloudfront.net%2Fuser_38xzZboKViGWJOttwIXH07lWA1P%2Fhf_20261212_185641_f515eecd-aa12-4321-bd19-745355e006db.png&w=1920&q=85',
  mp4box: 'https://unpkg.com/mp4box@0.5.2/dist/mp4box.all.min.js',
} as const;

export const LAYER_LABELS = [
  { text: 'BRIOCHE', dx: 874, dy: 239, mfx: 0.612, mfy: 0.232 },
  { text: 'HOUSE SAUCE', dx: 866, dy: 335, mfx: 0.595, mfy: 0.357 },
  { text: 'DOUBLE SMASH', dx: 898, dy: 531, mfx: 0.617, mfy: 0.598 },
  { text: 'PICKLES', dx: 866, dy: 623, mfx: 0.598, mfy: 0.71 },
] as const;

export const LINEUP_TAGS = [
  { text: 'CLASSIC', x: 0.0993, y: 0.479 },
  { text: 'BACON', x: 0.268, y: 0.421 },
  { text: 'TRUFFLE', x: 0.4174, y: 0.495 },
  { text: 'CHICKEN', x: 0.568, y: 0.321 },
  { text: 'FIRE', x: 0.72, y: 0.509 },
  { text: 'GARDEN', x: 0.8917, y: 0.396 },
] as const;

const BG_COLOR = '#110E09';
const FPS = 25;
const CLIP_A_FRAMES = 106;
const CLIP_A_LAST = 105;
const CLIP_B_END = 4.2;
const CLIP_B_LAST = Math.round(CLIP_B_END * FPS); // 105
const CLIP_C_MAX_T = 3.3;
const CLIP_C_MAX_FRAME = Math.floor(CLIP_C_MAX_T * FPS); // 82 (never shows post-3.3s tail)
const LRU_LIMIT = 60;

type ClipKey = 'A' | 'B' | 'C';

interface LenisLike {
  raf: (time: number) => void;
  scrollTo: (
    target: number,
    opts?: { duration?: number; easing?: (t: number) => number; immediate?: boolean }
  ) => void;
  destroy: () => void;
}

declare global {
  interface Window {
    Lenis?: new (opts: {
      duration?: number;
      easing?: (t: number) => number;
      smoothWheel?: boolean;
    }) => LenisLike;
  }
}

const clamp = (v: number, lo = 0, hi = 1): number => Math.min(hi, Math.max(lo, v));
const lerp = (a: number, b: number, t: number): number => a + (b - a) * t;
const seg = (v: number, a: number, b: number): number => clamp((v - a) / (b - a));
const smoothstep = (t: number): number => t * t * (3 - 2 * t);
const easeInOutCubic = (t: number): number =>
  t < 0.5 ? 4 * t * t * t : 1 - Math.pow(-2 * t + 2, 3) / 2;
const easeOutCubic = (t: number): number => 1 - Math.pow(1 - t, 3);

function setVis(el: HTMLElement | null, opacity: number): void {
  if (!el) return;
  const o = clamp(opacity);
  el.style.opacity = o <= 0.001 ? '0' : o.toFixed(4);
  el.style.visibility = o <= 0.001 ? 'hidden' : 'visible';
}

function createWorkerScript(): string {
  return `
    self.importScripts('${ASSETS.mp4box}');

    const OUT_W = 1600;
    const OUT_H = 900;
    const FPS = ${FPS};
    const canvasPool = [];

    function getCanvas() {
      if (canvasPool.length > 0) return canvasPool.pop();
      return new OffscreenCanvas(OUT_W, OUT_H);
    }

    function releaseCanvas(c) {
      if (canvasPool.length < 6) canvasPool.push(c);
    }

    async function decodeClip(key, url) {
      const res = await fetch(url, { mode: 'cors' });
      if (!res.ok) throw new Error('HTTP ' + res.status + ' for ' + key);
      const buffer = await res.arrayBuffer();
      buffer.fileStart = 0;

      const mp4boxfile = MP4Box.createFile();
      let videoTrack = null;
      let decoder = null;
      let decoderError = null;
      let samplesReceived = 0;
      let maxIndex = -1;
      const pendingBlobs = [];

      const ready = new Promise((resolve, reject) => {
        mp4boxfile.onError = (e) => reject(new Error(String(e)));

        mp4boxfile.onReady = (info) => {
          try {
            videoTrack = info.videoTracks[0];
            if (!videoTrack) throw new Error('No video track in ' + key);

            const trak = mp4boxfile.getTrackById(videoTrack.id);
            const entries = trak && trak.mdia && trak.mdia.minf && trak.mdia.minf.stbl && trak.mdia.minf.stbl.stsd
              ? trak.mdia.minf.stbl.stsd.entries
              : [];
            let description = undefined;
            for (const entry of entries) {
              const box = entry.avcC || entry.hvcC || entry.vpcC || entry.av1C;
              if (box) {
                const stream = new DataStream(undefined, 0, DataStream.BIG_ENDIAN);
                box.write(stream);
                description = new Uint8Array(stream.buffer, 8, Math.max(0, stream.position - 8));
                break;
              }
            }

            const codedWidth = (videoTrack.video && videoTrack.video.width) || videoTrack.track_width || 1920;
            const codedHeight = (videoTrack.video && videoTrack.video.height) || videoTrack.track_height || 1080;

            decoder = new VideoDecoder({
              output: (frame) => {
                const i = Math.round((frame.timestamp / 1e6) * FPS);
                if (i > maxIndex) maxIndex = i;
                const oc = getCanvas();
                const ctx = oc.getContext('2d');
                ctx.drawImage(frame, 0, 0, OUT_W, OUT_H);
                frame.close();

                const p = oc.convertToBlob({ type: 'image/jpeg', quality: 0.9 })
                  .then((blob) => {
                    releaseCanvas(oc);
                    self.postMessage({ type: 'frame', key, i, blob });
                  })
                  .catch((err) => {
                    releaseCanvas(oc);
                    decoderError = err;
                  });
                pendingBlobs.push(p);
              },
              error: (err) => {
                decoderError = err;
              },
            });

            const config = { codec: videoTrack.codec, codedWidth, codedHeight };
            if (description) config.description = description;
            decoder.configure(config);

            mp4boxfile.setExtractionOptions(videoTrack.id, null, { nbSamples: 10000 });
            mp4boxfile.start();
          } catch (err) {
            reject(err);
          }
        };

        mp4boxfile.onSamples = (_id, _user, samples) => {
          if (!decoder) return;
          for (let j = 0; j < samples.length; j++) {
            const s = samples[j];
            const chunk = new EncodedVideoChunk({
              type: s.is_sync ? 'key' : 'delta',
              timestamp: (s.cts * 1e6) / s.timescale,
              duration: (s.duration * 1e6) / s.timescale,
              data: s.data,
            });
            decoder.decode(chunk);
            samplesReceived++;
          }
        };

        try {
          mp4boxfile.appendBuffer(buffer);
          mp4boxfile.flush();
          resolve();
        } catch (err) {
          reject(err);
        }
      });

      await ready;
      if (!decoder) throw new Error('Decoder not initialized for ' + key);
      if (decoderError) throw decoderError;

      // Flush decoder and wait for all JPEG conversions
      await decoder.flush();
      await Promise.all(pendingBlobs);
      decoder.close();

      if (decoderError) throw decoderError;
      self.postMessage({ type: 'done', key, count: samplesReceived, maxIndex });
    }

    self.onmessage = async (ev) => {
      const { key, url } = ev.data || {};
      if (!key || !url) return;
      try {
        await decodeClip(key, url);
      } catch (err) {
        self.postMessage({ type: 'error', key, message: String(err && err.message ? err.message : err) });
      }
    };
  `;
}

export interface EngineElements {
  story: HTMLElement;
  stage: HTMLElement;
  canvas: HTMLCanvasElement;
  plate: HTMLImageElement;
  s1a: HTMLElement;
  s1b: HTMLElement;
  s2t: HTMLElement;
  s3t: HTMLElement;
  prevBtn: HTMLButtonElement;
  nextBtn: HTMLButtonElement;
  dash: HTMLElement;
  dashButtons: HTMLButtonElement[];
  labEls: HTMLElement[];
  labLines: HTMLElement[];
  tagEls: HTMLElement[];
  revealEls: HTMLElement[];
}

export function mountScrollEngine(els: EngineElements): () => void {
  let destroyed = false;
  let rafId = 0;
  let lenis: LenisLike | null = null;
  let lenisPollTimer = 0;

  const ctx = els.canvas.getContext('2d', { alpha: true });
  const maskCanvas = document.createElement('canvas');
  const maskCtx = maskCanvas.getContext('2d');

  // Viewport dimensions
  let W = window.innerWidth;
  let H = window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let u = 1;
  let isMobile = W <= 820;
  let scrollSpan = 6 * H;

  // Reduced motion
  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Film frame storage: JPEG blobs per clip + shared 60-entry ImageBitmap LRU cache
  const blobs: Record<ClipKey, Map<number, Blob>> = {
    A: new Map(),
    B: new Map(),
    C: new Map(),
  };
  const maxDecoded: Record<ClipKey, number> = { A: -1, B: -1, C: -1 };
  const clipDone: Record<ClipKey, boolean> = { A: false, B: false, C: false };
  const clipResolve: Partial<Record<ClipKey, () => void>> = {};

  const lru = new Map<string, ImageBitmap>();
  const inflight = new Set<string>();

  // Fallback HTMLVideoElements (only used if WebCodecs fails or is unsupported)
  let useVideoFallback = false;
  const fallbackVideos: Partial<Record<ClipKey, HTMLVideoElement>> = {};

  // Start still image
  const startStill = new Image();
  startStill.crossOrigin = 'anonymous';
  startStill.referrerPolicy = 'no-referrer';
  let startStillReady = false;
  startStill.onload = () => {
    startStillReady = true;
  };
  startStill.src = ASSETS.startStill;

  // Plate image
  els.plate.crossOrigin = 'anonymous';
  els.plate.referrerPolicy = 'no-referrer';
  els.plate.src = ASSETS.plate;

  // Intro state
  let introStarted = false;
  let introDone = prefersReduced;
  let introStartMs = 0;

  // Scroll tracking
  let prevS = 0;
  let scrollDir = 1;

  // Resize & CSS unit sync
  function resize(): void {
    W = window.innerWidth;
    H = window.innerHeight;
    isMobile = W <= 820;
    u = isMobile ? 1 : Math.min(W / 1440, H / 810);
    dpr = Math.min(window.devicePixelRatio || 1, 2);

    document.documentElement.style.setProperty('--u', `${u}px`);

    scrollSpan = (isMobile ? 5.2 : 6) * H;
    els.story.style.height = `${H + scrollSpan}px`;

    const cw = Math.max(1, Math.round(W * dpr));
    const ch = Math.max(1, Math.round(H * dpr));
    if (els.canvas.width !== cw || els.canvas.height !== ch) {
      els.canvas.width = cw;
      els.canvas.height = ch;
    }
    if (maskCanvas.width !== cw || maskCanvas.height !== ch) {
      maskCanvas.width = cw;
      maskCanvas.height = ch;
    }

    positionPlate();
    layoutLabelsStatic();
  }

  function getPlateRect(): { px: number; py: number; pw: number; ph: number } {
    if (!isMobile) {
      const pw = 1440 * u;
      const ph = 810 * u;
      return {
        px: (W - pw) / 2,
        py: (H - ph) / 2,
        pw,
        ph,
      };
    }
    const pw = 1.04 * W;
    const ph = (pw * 9) / 16;
    const s3Rect = els.s3t.getBoundingClientRect();
    const s3Bottom = s3Rect.height > 0 ? 84 + s3Rect.height : 200;
    const spaceTop = s3Bottom + 24;
    const spaceBottom = H - 70;
    const py = spaceTop + (spaceBottom - spaceTop - ph) / 2;
    return {
      px: (W - pw) / 2,
      py,
      pw,
      ph,
    };
  }

  function positionPlate(): void {
    const { px, py, pw, ph } = getPlateRect();
    els.plate.style.left = `${px}px`;
    els.plate.style.top = `${py}px`;
    els.plate.style.width = `${pw}px`;
    els.plate.style.height = `${ph}px`;
  }

  function getFilmRect(s: number): { fx: number; fy: number; fw: number; fh: number } {
    const k2 = easeInOutCubic(seg(s, 0.02, 0.14));
    if (!isMobile) {
      const fw = lerp(1394, 1477, k2) * u;
      const fh = (fw * 9) / 16;
      const fy = H / 2 + lerp(-431, -374, k2) * u;
      const fx = W / 2 + lerp(4, -16, k2) * u - lerp(0.492, 0.48, k2) * fw;
      return { fx, fy, fw, fh };
    }
    const fw = 2.2 * W;
    const fh = (fw * 9) / 16;
    const cx = lerp(0.5, 0.385, k2) * W;
    const cy = lerp(0.5, 0.53, k2) * H;
    return {
      fx: cx - 0.485 * fw,
      fy: cy - 0.5 * fh,
      fw,
      fh,
    };
  }

  function layoutLabelsStatic(): void {
    if (!isMobile) {
      LAYER_LABELS.forEach((lab, i) => {
        const el = els.labEls[i];
        const line = els.labLines[i];
        if (!el || !line) return;
        const startX = W / 2 + (lab.dx - 720) * u;
        const endX = W / 2 + 240 * u;
        const cy = H / 2 + (lab.dy - 405) * u;
        el.style.left = `${startX}px`;
        el.style.top = `${cy}px`;
        line.style.width = `${Math.max(0, endX - startX)}px`;
      });
    } else {
      const { fx, fy, fw, fh } = getFilmRect(0.45);
      LAYER_LABELS.forEach((lab, i) => {
        const el = els.labEls[i];
        const line = els.labLines[i];
        if (!el || !line) return;
        const rawStart = fx + lab.mfx * fw + 7;
        const cy = fy + lab.mfy * fh;
        // Reserve space for the longest word ("DOUBLE SMASH" ~ 108px + 7px gap + 12px margin)
        const maxWordLeft = W - 120;
        const endX = Math.min(Math.max(0.655 * W, rawStart + 16), maxWordLeft - 7);
        const startX = Math.min(rawStart, endX - 12);
        el.style.left = `${startX}px`;
        el.style.top = `${cy}px`;
        line.style.width = `${Math.max(10, endX - startX)}px`;
      });
    }
  }

  function positionTags(plateRect: { px: number; py: number; pw: number; ph: number }): void {
    LINEUP_TAGS.forEach((tag, i) => {
      const el = els.tagEls[i];
      if (!el) return;
      el.style.left = `${plateRect.px + tag.x * plateRect.pw}px`;
      el.style.top = `${plateRect.py + tag.y * plateRect.ph}px`;
    });
  }

  // LRU helpers
  function touchBitmap(key: string): ImageBitmap | undefined {
    const bmp = lru.get(key);
    if (!bmp) return undefined;
    lru.delete(key);
    lru.set(key, bmp);
    return bmp;
  }

  function storeBitmap(key: string, bmp: ImageBitmap): void {
    if (lru.has(key)) {
      const old = lru.get(key);
      if (old && old !== bmp) old.close();
      lru.delete(key);
    }
    lru.set(key, bmp);
    while (lru.size > LRU_LIMIT) {
      const oldestKey = lru.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = lru.get(oldestKey);
      lru.delete(oldestKey);
      if (oldest) oldest.close();
    }
  }

  function requestBitmap(clip: ClipKey, idx: number): void {
    const id = `${clip}:${idx}`;
    if (lru.has(id) || inflight.has(id)) return;
    const blob = blobs[clip].get(idx);
    if (!blob) return;
    inflight.add(id);
    createImageBitmap(blob)
      .then((bmp) => {
        inflight.delete(id);
        if (destroyed) {
          bmp.close();
          return;
        }
        storeBitmap(id, bmp);
      })
      .catch(() => {
        inflight.delete(id);
      });
  }

  function prefetchAround(clip: ClipKey, idx: number): void {
    const behind = scrollDir >= 0 ? 3 : 8;
    const ahead = scrollDir >= 0 ? 8 : 3;
    const lo = Math.max(0, idx - behind);
    const hi = Math.min(Math.max(0, maxDecoded[clip]), idx + ahead);
    for (let k = lo; k <= hi; k++) {
      requestBitmap(clip, k);
    }
  }

  function getBestBitmap(clip: ClipKey, targetIdx: number): ImageBitmap | null {
    const clampedIdx = Math.max(0, Math.round(targetIdx));
    const exact = touchBitmap(`${clip}:${clampedIdx}`);
    if (exact) return exact;

    // Request target right away
    requestBitmap(clip, clampedIdx);

    // Draw the last decoded frame before it (never blank)
    for (let k = clampedIdx - 1; k >= 0; k--) {
      const prev = touchBitmap(`${clip}:${k}`);
      if (prev) return prev;
      if (blobs[clip].has(k)) {
        requestBitmap(clip, k);
      }
    }

    // If clip B/C has no cached frame yet, fall back to previous clip's final frame
    if (clip === 'C') {
      return getBestBitmap('B', CLIP_B_LAST);
    }
    if (clip === 'B') {
      return getBestBitmap('A', CLIP_A_LAST);
    }
    return null;
  }

  // Fallback <video> loader (only if WebCodecs is unavailable or errors)
  function enableVideoFallback(): void {
    if (useVideoFallback) return;
    useVideoFallback = true;
    const entries: Array<[ClipKey, string]> = [
      ['A', ASSETS.clipA],
      ['B', ASSETS.clipB],
      ['C', ASSETS.clipC],
    ];
    for (const [key, url] of entries) {
      const v = document.createElement('video');
      v.src = url;
      v.crossOrigin = 'anonymous';
      v.muted = true;
      v.playsInline = true;
      v.preload = 'auto';
      v.load();
      fallbackVideos[key] = v;
    }
    if (!introStarted && !prefersReduced) {
      introStarted = true;
      introStartMs = performance.now();
    }
  }

  function getFallbackVideoSource(clip: ClipKey, t: number): HTMLVideoElement | null {
    const v = fallbackVideos[clip];
    if (!v || v.readyState < 2) return null;
    if (Math.abs(v.currentTime - t) > 0.04 && !v.seeking) {
      try {
        v.currentTime = clamp(t, 0, Math.max(0, (v.duration || 4.24) - 0.01));
      } catch {
        // ignore seek race
      }
    }
    return v;
  }

  // Start Web Worker decoding
  let worker: Worker | null = null;
  let workerBlobUrl: string | null = null;

  function initWorker(): void {
    if (
      typeof Worker === 'undefined' ||
      typeof OffscreenCanvas === 'undefined' ||
      typeof (window as unknown as { VideoDecoder?: unknown }).VideoDecoder === 'undefined'
    ) {
      enableVideoFallback();
      return;
    }

    try {
      const blob = new Blob([createWorkerScript()], { type: 'application/javascript' });
      workerBlobUrl = URL.createObjectURL(blob);
      worker = new Worker(workerBlobUrl);
    } catch {
      enableVideoFallback();
      return;
    }

    worker.onmessage = (ev) => {
      if (destroyed) return;
      const msg = ev.data;
      if (msg.type === 'frame') {
        const key = msg.key as ClipKey;
        const i = msg.i as number;
        blobs[key].set(i, msg.blob as Blob);
        if (i > maxDecoded[key]) maxDecoded[key] = i;
        // Warm early frames of Clip A immediately
        if (key === 'A' && i <= 12) requestBitmap('A', i);
        if (key === 'A' && blobs.A.size >= CLIP_A_FRAMES) {
          clipResolve.A?.();
        }
      } else if (msg.type === 'done') {
        const key = msg.key as ClipKey;
        clipDone[key] = true;
        clipResolve[key]?.();
      } else if (msg.type === 'error') {
        const key = msg.key as ClipKey;
        if (key === 'A' && blobs.A.size === 0) {
          enableVideoFallback();
        }
        clipResolve[key]?.();
      }
    };

    worker.onerror = () => {
      if (blobs.A.size === 0) enableVideoFallback();
      clipResolve.A?.();
    };
  }

  function decodeClipInWorker(key: ClipKey, url: string, timeoutMs = 15000): Promise<void> {
    return new Promise((resolve) => {
      if (!worker || destroyed) {
        resolve();
        return;
      }
      let settled = false;
      const finish = () => {
        if (settled) return;
        settled = true;
        window.clearTimeout(timer);
        delete clipResolve[key];
        resolve();
      };
      const timer = window.setTimeout(finish, timeoutMs);
      clipResolve[key] = finish;
      worker.postMessage({ key, url });
    });
  }

  // Reveal Section 1 elements
  function triggerReveal(): void {
    if (prefersReduced) {
      els.revealEls.forEach((el) => {
        el.style.opacity = '1';
        el.style.transform = 'none';
      });
      return;
    }

    const failsafe = window.setTimeout(() => {
      els.revealEls.forEach((el) => {
        el.style.opacity = '1';
        el.style.transform = 'none';
      });
    }, 2600);

    let index = 0;
    els.revealEls.forEach((el) => {
      // Only stagger visible elements in the active layout so delays match 150 + 80*i
      const computed = window.getComputedStyle(el);
      const isHidden = computed.display === 'none';
      const delay = isHidden ? 0 : 150 + 80 * index++;
      el.animate(
        [
          { opacity: 0, transform: 'translateY(16px)' },
          { opacity: 1, transform: 'none' },
        ],
        {
          duration: 1000,
          delay,
          easing: 'cubic-bezier(0.2, 0.7, 0.2, 1)',
          fill: 'forwards',
        }
      );
    });

    // Clear failsafe after animations finish cleanly
    window.setTimeout(() => window.clearTimeout(failsafe), 2700);
  }

  // Load sequence
  async function startLoadSequence(): Promise<void> {
    if (document.fonts && document.fonts.ready) {
      try {
        await document.fonts.ready;
      } catch {
        // continue
      }
    }
    if (destroyed) return;
    triggerReveal();

    initWorker();
    if (useVideoFallback) return;

    await decodeClipInWorker('A', ASSETS.clipA, 15000);
    if (destroyed) return;

    if (!prefersReduced && !introDone) {
      introStarted = true;
      introStartMs = performance.now();
    }

    // Warm clip A end frame + decode B and C in the background
    requestBitmap('A', CLIP_A_LAST);
    await decodeClipInWorker('B', ASSETS.clipB, 45000);
    if (destroyed) return;
    await decodeClipInWorker('C', ASSETS.clipC, 45000);
  }

  // Lenis smooth scroll
  function initLenis(): void {
    const setup = () => {
      if (destroyed) return;
      if (window.Lenis && !lenis) {
        lenis = new window.Lenis({
          duration: 1.35,
          easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
          smoothWheel: true,
        });
      }
    };
    setup();
    if (!lenis) {
      let attempts = 0;
      lenisPollTimer = window.setInterval(() => {
        attempts++;
        setup();
        if (lenis || attempts > 30) {
          window.clearInterval(lenisPollTimer);
        }
      }, 150);
    }
  }

  function scrollToFraction(targetS: number, duration = 1.2): void {
    const y = clamp(targetS) * scrollSpan;
    if (lenis) {
      lenis.scrollTo(y, {
        duration,
        easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
      });
    } else {
      window.scrollTo({ top: y, behavior: prefersReduced ? 'auto' : 'smooth' });
    }
  }

  // Arrow & dash handlers
  const onPrev = () => scrollToFraction(0.3, 1.2);
  const onNext = () => scrollToFraction(0.4, 1.2);
  const dashTargets = [0, 0.4, 0.88];
  const dashHandlers = dashTargets.map((t) => () => scrollToFraction(t, 1.2));

  els.prevBtn.addEventListener('click', onPrev);
  els.nextBtn.addEventListener('click', onNext);
  els.dashButtons.forEach((btn, i) => btn.addEventListener('click', dashHandlers[i]));

  // Canvas drawing helpers
  function drawFrameWithTopStretch(
    targetCtx: CanvasRenderingContext2D,
    src: ImageBitmap | HTMLImageElement | HTMLVideoElement,
    fx: number,
    fy: number,
    fw: number,
    fh: number,
    alpha: number
  ): void {
    if (alpha <= 0.001) return;
    targetCtx.save();
    targetCtx.globalAlpha = clamp(alpha);
    targetCtx.drawImage(src, fx, fy, fw, fh);

    // Top stretch: while frame top is below page top, stretch top 2 source rows (2/900) up into the gap
    if (fy > 0) {
      const sh =
        src instanceof HTMLImageElement
          ? src.naturalHeight
          : src instanceof HTMLVideoElement
          ? src.videoHeight
          : src.height;
      const sw =
        src instanceof HTMLImageElement
          ? src.naturalWidth
          : src instanceof HTMLVideoElement
          ? src.videoWidth
          : src.width;
      if (sh > 0 && sw > 0) {
        const rows = Math.max(2, (2 / 900) * sh);
        targetCtx.drawImage(src, 0, 0, sw, rows, fx, 0, fw, fy + 1);
      }
    }
    targetCtx.restore();
  }

  function drawClipAtTime(
    targetCtx: CanvasRenderingContext2D,
    clip: ClipKey,
    t: number,
    fx: number,
    fy: number,
    fw: number,
    fh: number,
    alpha = 1
  ): boolean {
    if (useVideoFallback) {
      const v = getFallbackVideoSource(clip, t);
      if (v) {
        drawFrameWithTopStretch(targetCtx, v, fx, fy, fw, fh, alpha);
        return true;
      }
      return false;
    }

    const maxIdx =
      clip === 'C'
        ? Math.min(CLIP_C_MAX_FRAME, maxDecoded.C >= 0 ? maxDecoded.C : CLIP_C_MAX_FRAME)
        : Math.max(0, maxDecoded[clip]);

    if (blobs[clip].size === 0 && maxDecoded[clip] < 0) {
      // Nothing decoded yet for this clip; try fallback to prior clip's final frame
      if (clip === 'B' && blobs.A.size > 0) {
        const prev = getBestBitmap('A', CLIP_A_LAST);
        if (prev) {
          drawFrameWithTopStretch(targetCtx, prev, fx, fy, fw, fh, alpha);
          return true;
        }
      } else if (clip === 'C' && blobs.B.size > 0) {
        const prev = getBestBitmap('B', CLIP_B_LAST);
        if (prev) {
          drawFrameWithTopStretch(targetCtx, prev, fx, fy, fw, fh, alpha);
          return true;
        }
      }
      return false;
    }

    const f = clamp(t * FPS, 0, maxIdx);
    const i0 = Math.floor(f);
    const frac = f - i0;
    const i1 = Math.min(i0 + 1, maxIdx);

    prefetchAround(clip, i0);

    const bmp0 = getBestBitmap(clip, i0);
    if (!bmp0) return false;

    drawFrameWithTopStretch(targetCtx, bmp0, fx, fy, fw, fh, alpha);

    if (frac > 0.01 && i1 !== i0) {
      const bmp1 = touchBitmap(`${clip}:${i1}`);
      if (bmp1 && bmp1 !== bmp0) {
        drawFrameWithTopStretch(targetCtx, bmp1, fx, fy, fw, fh, alpha * frac);
      } else {
        requestBitmap(clip, i1);
      }
    }
    return true;
  }

  function applySideAndBottomFeather(
    targetCtx: CanvasRenderingContext2D,
    fx: number,
    fy: number,
    fw: number,
    fh: number
  ): void {
    const feather = Math.max(40, 0.04 * fw);

    targetCtx.fillStyle = BG_COLOR;
    // Solid fills outside left, right, bottom edges
    if (fx > 0) targetCtx.fillRect(0, 0, fx + 1, H);
    const rightEdge = fx + fw;
    if (rightEdge < W) targetCtx.fillRect(rightEdge - 1, 0, W - rightEdge + 1, H);
    const bottomEdge = fy + fh;
    if (bottomEdge < H) targetCtx.fillRect(0, bottomEdge - 1, W, H - bottomEdge + 1);

    // Left edge feather
    const lg = targetCtx.createLinearGradient(fx, 0, fx + feather, 0);
    lg.addColorStop(0, BG_COLOR);
    lg.addColorStop(1, 'rgba(17, 14, 9, 0)');
    targetCtx.fillStyle = lg;
    targetCtx.fillRect(fx, 0, feather, Math.min(H, Math.max(0, bottomEdge)));

    // Right edge feather
    const rg = targetCtx.createLinearGradient(rightEdge, 0, rightEdge - feather, 0);
    rg.addColorStop(0, BG_COLOR);
    rg.addColorStop(1, 'rgba(17, 14, 9, 0)');
    targetCtx.fillStyle = rg;
    targetCtx.fillRect(rightEdge - feather, 0, feather, Math.min(H, Math.max(0, bottomEdge)));

    // Bottom edge feather
    const bg = targetCtx.createLinearGradient(0, bottomEdge, 0, bottomEdge - feather);
    bg.addColorStop(0, BG_COLOR);
    bg.addColorStop(1, 'rgba(17, 14, 9, 0)');
    targetCtx.fillStyle = bg;
    targetCtx.fillRect(fx, bottomEdge - feather, fw, feather);
  }

  function renderFrame(now: number): void {
    if (!ctx) return;

    const s = scrollSpan > 0 ? clamp(window.scrollY / scrollSpan, 0, 1) : 0;
    if (Math.abs(s - prevS) > 0.0001) {
      scrollDir = s >= prevS ? 1 : -1;
      prevS = s;
    }

    if (s > 0.0005 && !introDone) {
      introDone = true;
    }

    // Active clip & time
    let clip: ClipKey = 'A';
    let clipTime = 0;
    let seamPrev: { clip: ClipKey; t: number; alpha: number } | null = null;

    if (s <= 0.0001) {
      clip = 'A';
      if (prefersReduced || introDone) {
        clipTime = 4.24;
      } else if (introStarted) {
        const elapsed = (now - introStartMs) / 1000;
        if (elapsed >= 4.2) {
          introDone = true;
          clipTime = 4.24;
        } else {
          clipTime = elapsed;
        }
      } else {
        clipTime = 0;
      }
    } else if (s < 0.3) {
      clip = 'B';
      clipTime = (s / 0.3) * 2.0;
      if (clipTime < 0.5) {
        seamPrev = { clip: 'A', t: 4.24, alpha: 1 - smoothstep(clipTime / 0.5) };
      }
    } else if (s < 0.4) {
      clip = 'B';
      const u2 = (s - 0.3) / 0.1;
      clipTime = 2.0 + easeOutCubic(u2) * (CLIP_B_END - 2.0);
    } else if (s < 0.55) {
      clip = 'B';
      clipTime = CLIP_B_END;
    } else if (s < 0.75) {
      clip = 'C';
      const u3 = (s - 0.55) / 0.2;
      clipTime = u3 * CLIP_C_MAX_T;
      if (clipTime < 0.5) {
        seamPrev = { clip: 'B', t: CLIP_B_END, alpha: 1 - smoothstep(clipTime / 0.5) };
      }
    } else {
      clip = 'C';
      clipTime = CLIP_C_MAX_T;
    }

    // Placement
    const { fx, fy, fw, fh } = getFilmRect(s);
    const plateRect = getPlateRect();
    const land = easeInOutCubic(seg(s, 0.75, 0.85));

    // Plate opacity & position
    const plateOp = smoothstep(seg(s, 0.765, 0.845));
    els.plate.style.opacity = plateOp <= 0.001 ? '0' : plateOp.toFixed(4);
    els.plate.style.visibility = plateOp <= 0.001 ? 'hidden' : 'visible';
    positionPlate();
    positionTags(plateRect);

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (land <= 0.0001) {
      // Standard full-bleed dark-stage mode
      ctx.fillStyle = BG_COLOR;
      ctx.fillRect(0, 0, W, H);

      const drew = drawClipAtTime(ctx, clip, clipTime, fx, fy, fw, fh, 1);

      if (!drew && startStillReady) {
        drawFrameWithTopStretch(ctx, startStill, fx, fy, fw, fh, 1);
      }

      if (seamPrev && seamPrev.alpha > 0.001) {
        drawClipAtTime(ctx, seamPrev.clip, seamPrev.t, fx, fy, fw, fh, seamPrev.alpha);
      }

      applySideAndBottomFeather(ctx, fx, fy, fw, fh);
    } else {
      // Landing on the TRUFFLE plinth: clear canvas so plate shows underneath, cut burger out with elliptical mask
      ctx.clearRect(0, 0, W, H);

      const startCx = fx + 0.493 * fw;
      const startCy = fy + 0.53 * fh;
      const k = (0.151 * plateRect.pw) / (0.346 * fw);
      const targetCx = plateRect.px + 0.4155 * plateRect.pw;
      const targetCy = plateRect.py + 0.808 * plateRect.ph - (0.833 - 0.53) * fh * k;

      const sc = lerp(1, k, land);
      const bcx = lerp(startCx, targetCx, land);
      const bcy = lerp(startCy, targetCy, land);

      const dw = fw * sc;
      const dh = fh * sc;
      const dx = bcx - 0.493 * dw;
      const dy = bcy - 0.53 * dh;

      if (maskCtx) {
        maskCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        maskCtx.clearRect(0, 0, W, H);
        maskCtx.globalCompositeOperation = 'source-over';

        const drew = drawClipAtTime(maskCtx, 'C', CLIP_C_MAX_T, dx, dy, dw, dh, 1);
        if (!drew && startStillReady) {
          maskCtx.drawImage(startStill, dx, dy, dw, dh);
        }

        const mask = clamp(land * 3);
        const radiusMul = lerp(3, 1, mask);
        const rx = Math.max(1, 0.2 * dw * radiusMul);
        const ry = Math.max(1, 0.36 * dh * radiusMul);

        maskCtx.save();
        maskCtx.globalCompositeOperation = 'destination-in';
        maskCtx.translate(bcx, bcy);
        maskCtx.scale(rx, ry);
        const grad = maskCtx.createRadialGradient(0, 0, 0, 0, 0, 1);
        grad.addColorStop(0, 'rgba(0,0,0,1)');
        grad.addColorStop(0.8, 'rgba(0,0,0,1)');
        grad.addColorStop(1, 'rgba(0,0,0,0)');
        maskCtx.fillStyle = grad;
        const padX = Math.max(dw, W) / rx + 2;
        const padY = Math.max(dh, H) / ry + 2;
        maskCtx.fillRect(-padX, -padY, padX * 2, padY * 2);
        maskCtx.restore();

        // Draw masked burger onto main canvas
        ctx.drawImage(maskCanvas, 0, 0, maskCanvas.width, maskCanvas.height, 0, 0, W, H);
      }
    }

    // UI timing over scroll
    // Section 1 blocks
    const s1Op = 1 - smoothstep(seg(s, 0.02, 0.085));
    const s1Drift = seg(s, 0, 0.1) * 60 * u;
    setVis(els.s1a, s1Op);
    setVis(els.s1b, s1Op);
    els.s1a.style.transform = `translateY(${-s1Drift}px)`;
    els.s1b.style.transform = `translateY(${-s1Drift}px)`;

    // Section 2 title
    const s2In = smoothstep(seg(s, 0.06, 0.12));
    const s2Rise = (1 - easeOutCubic(seg(s, 0.06, 0.13))) * 26 * u;
    const s2Out = 1 - smoothstep(seg(s, 0.6, 0.72));
    const s2ExitY = -easeInOutCubic(seg(s, 0.6, 0.72)) * 0.28 * H;
    setVis(els.s2t, s2In * s2Out);
    els.s2t.style.transform = `translate(-50%, ${s2Rise + s2ExitY}px)`;

    // Section 2 layer labels
    const labOut = 1 - smoothstep(seg(s, 0.555, 0.585));
    els.labEls.forEach((el, i) => {
      const p = seg(s, 0.36 + 0.012 * i, 0.4 + 0.012 * i);
      const labOp = smoothstep(p) * labOut;
      setVis(el, labOp);
      const line = els.labLines[i];
      if (line) {
        const lenScale = 0.2 + 0.8 * easeOutCubic(p);
        line.style.transform = `scaleX(${lenScale.toFixed(4)})`;
      }
    });

    // Arrows
    const arrowOp = smoothstep(seg(s, 0.1, 0.14)) * (1 - smoothstep(seg(s, 0.58, 0.66)));
    setVis(els.prevBtn, arrowOp);
    setVis(els.nextBtn, arrowOp);

    // Dashes
    const dashOp = 1 - smoothstep(seg(s, 0.68, 0.76));
    setVis(els.dash, dashOp);
    const activeDash = s < 0.08 ? 0 : 1;
    els.dashButtons.forEach((btn, i) => {
      btn.classList.toggle('on', i === activeDash);
    });

    // Section 3 copy
    const s3p = seg(s, 0.8, 0.88);
    const s3Op = smoothstep(s3p);
    const s3Rise = (1 - easeOutCubic(s3p)) * 30 * u;
    setVis(els.s3t, s3Op);
    els.s3t.style.transform = `translateY(${s3Rise}px)`;

    // Section 3 tags
    els.tagEls.forEach((el, i) => {
      const tp = seg(s, 0.83 + 0.01 * i, 0.89 + 0.01 * i);
      setVis(el, smoothstep(tp));
      const rise = (1 - easeOutCubic(tp)) * 10;
      el.style.transform = `translate(-50%, ${rise}px)`;
    });
  }

  function loop(now: number): void {
    if (destroyed) return;
    if (lenis) lenis.raf(now);
    renderFrame(now);
    rafId = requestAnimationFrame(loop);
  }

  // Boot
  resize();
  window.addEventListener('resize', resize);
  initLenis();
  startLoadSequence();
  rafId = requestAnimationFrame(loop);

  return () => {
    destroyed = true;
    cancelAnimationFrame(rafId);
    window.clearInterval(lenisPollTimer);
    window.removeEventListener('resize', resize);
    els.prevBtn.removeEventListener('click', onPrev);
    els.nextBtn.removeEventListener('click', onNext);
    els.dashButtons.forEach((btn, i) => btn.removeEventListener('click', dashHandlers[i]));
    if (lenis) {
      lenis.destroy();
      lenis = null;
    }
    if (worker) {
      worker.terminate();
      worker = null;
    }
    if (workerBlobUrl) {
      URL.revokeObjectURL(workerBlobUrl);
      workerBlobUrl = null;
    }
    for (const bmp of lru.values()) {
      bmp.close();
    }
    lru.clear();
    Object.values(fallbackVideos).forEach((v) => {
      if (v) {
        v.pause();
        v.removeAttribute('src');
        v.load();
      }
    });
  };
}
