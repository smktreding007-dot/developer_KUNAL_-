// Scroll film engine for Developed by KUNAL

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
  const hidden = o <= 0.001;
  const nextOp = hidden ? '0' : o.toFixed(3);
  const nextVis = hidden ? 'hidden' : 'visible';
  if (el.style.opacity !== nextOp) el.style.opacity = nextOp;
  if (el.style.visibility !== nextVis) el.style.visibility = nextVis;
}

function createWorkerScript(outW: number, outH: number, quality: number): string {
  return `
    self.importScripts('${ASSETS.mp4box}');

    const OUT_W = ${outW};
    const OUT_H = ${outH};
    const QUALITY = ${quality};
    const FPS = ${FPS};
    const canvasPool = [];

    function getCanvas() {
      if (canvasPool.length > 0) return canvasPool.pop();
      return new OffscreenCanvas(OUT_W, OUT_H);
    }

    function releaseCanvas(c) {
      if (canvasPool.length < 4) canvasPool.push(c);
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
                // Clip C tail after 3.3s is never displayed — skip encoding it to save time & RAM
                if (key === 'C' && i > ${CLIP_C_MAX_FRAME + 1}) {
                  frame.close();
                  return;
                }
                if (i > maxIndex) maxIndex = i;
                const oc = getCanvas();
                const ctx = oc.getContext('2d');
                ctx.drawImage(frame, 0, 0, OUT_W, OUT_H);
                frame.close();

                const p = oc.convertToBlob({ type: 'image/jpeg', quality: QUALITY })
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

  // Lock dimensions strictly to #stage so 100svh mobile Chrome URL bar collapse NEVER squishes canvas!
  let W = els.stage.clientWidth || window.innerWidth;
  let H = els.stage.clientHeight || window.innerHeight;
  let dpr = Math.min(window.devicePixelRatio || 1, 2);
  let u = 1;
  let isMobile = W <= 820;
  let scrollSpan = 6 * H;
  let cachedS3tHeight = 200;
  let plateRect = { px: 0, py: 0, pw: 1, ph: 1 };

  // Reduced motion
  const prefersReduced =
    typeof window.matchMedia === 'function' &&
    window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  // Frame storage: JPEG blobs per clip + shared 60-entry LRU + pinned key transition bitmaps
  const blobs: Record<ClipKey, Map<number, Blob>> = {
    A: new Map(),
    B: new Map(),
    C: new Map(),
  };
  const maxDecoded: Record<ClipKey, number> = { A: -1, B: -1, C: -1 };
  const clipDone: Record<ClipKey, boolean> = { A: false, B: false, C: false };
  const clipResolve: Partial<Record<ClipKey, () => void>> = {};

  // Pinned bitmaps are NEVER evicted from memory, eliminating flicker & wrong-clip fallbacks!
  const pinned: {
    A_last: ImageBitmap | null;
    B_last: ImageBitmap | null;
    C_final: ImageBitmap | null;
  } = {
    A_last: null,
    B_last: null,
    C_final: null,
  };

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

  // Avoid redundant DOM style writes every frame
  let lastPlateOp = '';
  let lastPlateVis = '';
  let lastActiveDash = -1;

  function computePlateRect(): { px: number; py: number; pw: number; ph: number } {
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
    const s3Bottom = 84 + cachedS3tHeight;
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

  function applyPlateAndTagLayout(): void {
    plateRect = computePlateRect();
    els.plate.style.left = `${plateRect.px}px`;
    els.plate.style.top = `${plateRect.py}px`;
    els.plate.style.width = `${plateRect.pw}px`;
    els.plate.style.height = `${plateRect.ph}px`;

    LINEUP_TAGS.forEach((tag, i) => {
      const el = els.tagEls[i];
      if (!el) return;
      el.style.left = `${plateRect.px + tag.x * plateRect.pw}px`;
      el.style.top = `${plateRect.py + tag.y * plateRect.ph}px`;
    });
  }

  function measureS3tHeight(): void {
    const h = els.s3t.getBoundingClientRect().height;
    if (h > 0) cachedS3tHeight = h;
  }

  function resize(): void {
    // Always read #stage dimensions so canvas buffer matches CSS 100svh 1:1 with zero squish
    W = els.stage.clientWidth || window.innerWidth;
    H = els.stage.clientHeight || window.innerHeight;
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

    measureS3tHeight();
    applyPlateAndTagLayout();
    layoutLabelsStatic();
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
        const maxWordLeft = W - 120;
        const endX = Math.min(Math.max(0.655 * W, rawStart + 16), maxWordLeft - 7);
        const startX = Math.min(rawStart, endX - 12);
        el.style.left = `${startX}px`;
        el.style.top = `${cy}px`;
        line.style.width = `${Math.max(10, endX - startX)}px`;
      });
    }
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

  function pinFrame(slot: 'A_last' | 'B_last' | 'C_final', blob: Blob): void {
    createImageBitmap(blob)
      .then((bmp) => {
        if (destroyed) {
          bmp.close();
          return;
        }
        if (pinned[slot]) pinned[slot]?.close();
        pinned[slot] = bmp;
      })
      .catch(() => {
        // ignore
      });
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

    // Return pinned key transition frames immediately when requested
    if (clip === 'A' && clampedIdx >= CLIP_A_LAST && pinned.A_last) return pinned.A_last;
    if (clip === 'B' && clampedIdx >= CLIP_B_LAST && pinned.B_last) return pinned.B_last;
    if (clip === 'C' && clampedIdx >= CLIP_C_MAX_FRAME && pinned.C_final) return pinned.C_final;

    const exact = touchBitmap(`${clip}:${clampedIdx}`);
    if (exact) return exact;

    requestBitmap(clip, clampedIdx);

    // Search backwards for the last decoded frame before targetIdx (within the same clip only!)
    for (let k = clampedIdx - 1; k >= 0; k--) {
      const prev = touchBitmap(`${clip}:${k}`);
      if (prev) return prev;
      if (blobs[clip].has(k)) {
        requestBitmap(clip, k);
      }
    }

    return null;
  }

  // Fallback <video> loader (only if WebCodecs is unavailable or fails)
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
    const target = clamp(t, 0, Math.max(0, (v.duration || 4.24) - 0.01));
    if (Math.abs(v.currentTime - target) > 0.04 && !v.seeking) {
      try {
        v.currentTime = target;
      } catch {
        // ignore seek race
      }
    }
    return v;
  }

  // Two parallel Blob Workers after Clip A: workerAB (A then B) and workerC (C in parallel!)
  // So mobile users scrolling straight down get the cheese-poured landing frame MUCH faster.
  const workers: Worker[] = [];
  const workerUrls: string[] = [];

  function spawnWorker(): Worker | null {
    if (
      typeof Worker === 'undefined' ||
      typeof OffscreenCanvas === 'undefined' ||
      typeof (window as unknown as { VideoDecoder?: unknown }).VideoDecoder === 'undefined'
    ) {
      enableVideoFallback();
      return null;
    }
    try {
      // Mobile uses 1024x576 q=0.82 (2.5x faster decode & much lower RAM), desktop stays 1600x900 q=0.90
      const outW = isMobile ? 1024 : 1600;
      const outH = isMobile ? 576 : 900;
      const qual = isMobile ? 0.82 : 0.9;
      const blob = new Blob([createWorkerScript(outW, outH, qual)], {
        type: 'application/javascript',
      });
      const url = URL.createObjectURL(blob);
      const w = new Worker(url);
      workers.push(w);
      workerUrls.push(url);

      w.onmessage = (ev) => {
        if (destroyed) return;
        const msg = ev.data;
        if (msg.type === 'frame') {
          const key = msg.key as ClipKey;
          const i = msg.i as number;
          const frameBlob = msg.blob as Blob;
          blobs[key].set(i, frameBlob);
          if (i > maxDecoded[key]) maxDecoded[key] = i;

          // Pin critical seam & landing frames permanently
          if (key === 'A' && i === CLIP_A_LAST) pinFrame('A_last', frameBlob);
          if (key === 'B' && i === CLIP_B_LAST) pinFrame('B_last', frameBlob);
          if (key === 'C' && i === CLIP_C_MAX_FRAME) pinFrame('C_final', frameBlob);

          // Warm early frames of Clip A immediately for instant intro playback
          if (key === 'A' && i <= 12) requestBitmap('A', i);
          if (key === 'A' && blobs.A.size >= CLIP_A_FRAMES) {
            clipResolve.A?.();
          }
        } else if (msg.type === 'done') {
          const key = msg.key as ClipKey;
          clipDone[key] = true;
          // Ensure pinned frames are set even if clip ended 1 frame short
          if (key === 'A' && !pinned.A_last && maxDecoded.A >= 0) {
            const b = blobs.A.get(maxDecoded.A);
            if (b) pinFrame('A_last', b);
          }
          if (key === 'B' && !pinned.B_last && maxDecoded.B >= 0) {
            const b = blobs.B.get(maxDecoded.B);
            if (b) pinFrame('B_last', b);
          }
          if (key === 'C' && !pinned.C_final && maxDecoded.C >= 0) {
            const target = Math.min(CLIP_C_MAX_FRAME, maxDecoded.C);
            const b = blobs.C.get(target);
            if (b) pinFrame('C_final', b);
          }
          clipResolve[key]?.();
        } else if (msg.type === 'error') {
          const key = msg.key as ClipKey;
          if (key === 'A' && blobs.A.size === 0) {
            enableVideoFallback();
          }
          clipResolve[key]?.();
        }
      };

      w.onerror = () => {
        if (blobs.A.size === 0) enableVideoFallback();
        clipResolve.A?.();
      };

      return w;
    } catch {
      enableVideoFallback();
      return null;
    }
  }

  function decodeOnWorker(
    w: Worker | null,
    key: ClipKey,
    url: string,
    timeoutMs: number
  ): Promise<void> {
    return new Promise((resolve) => {
      if (!w || destroyed) {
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
      w.postMessage({ key, url });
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
      const computed = window.getComputedStyle(el);
      const isHidden = computed.display === 'none';
      const delay = isHidden ? 0 : 150 + 80 * index++;
      if (typeof el.animate === 'function') {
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
      } else {
        el.style.opacity = '1';
        el.style.transform = 'none';
      }
    });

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

    // Re-measure s3t height now that Castoro/Jost fonts are loaded!
    measureS3tHeight();
    applyPlateAndTagLayout();
    triggerReveal();

    const workerAB = spawnWorker();
    if (!workerAB || useVideoFallback) return;

    // Priority 1: Clip A (intro)
    await decodeOnWorker(workerAB, 'A', ASSETS.clipA, 12000);
    if (destroyed) return;

    // Fallback to video if WebCodecs produced zero frames
    if (blobs.A.size === 0) {
      enableVideoFallback();
      return;
    }

    if (!prefersReduced && !introDone) {
      introStarted = true;
      introStartMs = performance.now();
    }

    // Priority 2: Decode Clip B and Clip C in parallel so neither blocks the other!
    const workerC = spawnWorker();
    await Promise.all([
      decodeOnWorker(workerAB, 'B', ASSETS.clipB, 45000),
      workerC ? decodeOnWorker(workerC, 'C', ASSETS.clipC, 45000) : Promise.resolve(),
    ]);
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

  const onPrev = () => scrollToFraction(0.3, 1.2);
  const onNext = () => scrollToFraction(0.4, 1.2);
  const dashTargets = [0, 0.4, 0.88];
  const dashHandlers = dashTargets.map((t) => () => scrollToFraction(t, 1.2));

  els.prevBtn.addEventListener('click', onPrev);
  els.nextBtn.addEventListener('click', onNext);
  els.dashButtons.forEach((btn, i) => btn.addEventListener('click', dashHandlers[i]));

  // Canvas drawing helpers
  function drawFrame(
    targetCtx: CanvasRenderingContext2D,
    src: ImageBitmap | HTMLImageElement | HTMLVideoElement,
    fx: number,
    fy: number,
    fw: number,
    fh: number,
    alpha: number,
    skipTopStretch: boolean
  ): void {
    if (alpha <= 0.001) return;
    targetCtx.save();
    targetCtx.globalAlpha = clamp(alpha);
    targetCtx.drawImage(src, fx, fy, fw, fh);

    // Top stretch ONLY in standard full-bleed mode (never inside the plinth landing mask!)
    if (!skipTopStretch && fy > 0) {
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
    alpha = 1,
    skipTopStretch = false
  ): boolean {
    if (useVideoFallback) {
      const v = getFallbackVideoSource(clip, t);
      if (v) {
        drawFrame(targetCtx, v, fx, fy, fw, fh, alpha, skipTopStretch);
        return true;
      }
      return false;
    }

    const maxIdx =
      clip === 'C'
        ? Math.min(CLIP_C_MAX_FRAME, maxDecoded.C >= 0 ? maxDecoded.C : CLIP_C_MAX_FRAME)
        : Math.max(0, maxDecoded[clip]);

    if (blobs[clip].size === 0 && maxDecoded[clip] < 0) {
      // Only fall back to pinned COMPLETED frames — never mid-decode frames (squeeze bottle / exploded)!
      if (clip === 'B' && pinned.A_last) {
        drawFrame(targetCtx, pinned.A_last, fx, fy, fw, fh, alpha, skipTopStretch);
        return true;
      }
      if (clip === 'C') {
        const safe = pinned.B_last || pinned.A_last;
        if (safe) {
          drawFrame(targetCtx, safe, fx, fy, fw, fh, alpha, skipTopStretch);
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

    let bmp0 = getBestBitmap(clip, i0);
    if (!bmp0) {
      // Safe fallback only to pinned clean frames
      if (clip === 'B' && pinned.A_last) bmp0 = pinned.A_last;
      else if (clip === 'C') bmp0 = pinned.B_last || pinned.A_last;
      if (!bmp0) return false;
      drawFrame(targetCtx, bmp0, fx, fy, fw, fh, alpha, skipTopStretch);
      return true;
    }

    drawFrame(targetCtx, bmp0, fx, fy, fw, fh, alpha, skipTopStretch);

    if (frac > 0.01 && i1 !== i0) {
      const bmp1 = touchBitmap(`${clip}:${i1}`);
      if (bmp1 && bmp1 !== bmp0) {
        drawFrame(targetCtx, bmp1, fx, fy, fw, fh, alpha * frac, skipTopStretch);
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
    if (fx > 0) targetCtx.fillRect(0, 0, fx + 1, H);
    const rightEdge = fx + fw;
    if (rightEdge < W) targetCtx.fillRect(rightEdge - 1, 0, W - rightEdge + 1, H);
    const bottomEdge = fy + fh;
    if (bottomEdge < H) targetCtx.fillRect(0, bottomEdge - 1, W, H - bottomEdge + 1);

    const lg = targetCtx.createLinearGradient(fx, 0, fx + feather, 0);
    lg.addColorStop(0, BG_COLOR);
    lg.addColorStop(1, 'rgba(17, 14, 9, 0)');
    targetCtx.fillStyle = lg;
    targetCtx.fillRect(fx, 0, feather, Math.min(H, Math.max(0, bottomEdge)));

    const rg = targetCtx.createLinearGradient(rightEdge, 0, rightEdge - feather, 0);
    rg.addColorStop(0, BG_COLOR);
    rg.addColorStop(1, 'rgba(17, 14, 9, 0)');
    targetCtx.fillStyle = rg;
    targetCtx.fillRect(rightEdge - feather, 0, feather, Math.min(H, Math.max(0, bottomEdge)));

    const bg = targetCtx.createLinearGradient(0, bottomEdge, 0, bottomEdge - feather);
    bg.addColorStop(0, BG_COLOR);
    bg.addColorStop(1, 'rgba(17, 14, 9, 0)');
    targetCtx.fillStyle = bg;
    targetCtx.fillRect(fx, bottomEdge - feather, fw, feather);
  }

  function getLandingBitmap(): ImageBitmap | HTMLImageElement | HTMLVideoElement | null {
    // STRICTLY prefer Clip C's finished cheese-poured burger (never Clip B squeeze bottle or exploded stack!)
    if (useVideoFallback) {
      const vc = fallbackVideos.C;
      if (vc && vc.readyState >= 2) {
        return getFallbackVideoSource('C', CLIP_C_MAX_T);
      }
      return startStillReady ? startStill : null;
    }

    if (pinned.C_final) return pinned.C_final;

    // If Clip C is nearly done decoding (frame >= 72), use the highest available C frame cleanly
    if (maxDecoded.C >= 72) {
      for (let k = Math.min(CLIP_C_MAX_FRAME, maxDecoded.C); k >= 72; k--) {
        const b = touchBitmap(`C:${k}`);
        if (b) return b;
        if (blobs.C.has(k)) {
          requestBitmap('C', k);
        }
      }
    }

    // While Clip C is still decoding, show the clean finished Clip A burger instead of Clip B squeeze bottle!
    if (pinned.A_last) return pinned.A_last;
    return startStillReady ? startStill : null;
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
    const land = easeInOutCubic(seg(s, 0.75, 0.85));

    // Plate opacity (only update style when value changes)
    const plateOp = smoothstep(seg(s, 0.765, 0.845));
    const plateHidden = plateOp <= 0.001;
    const nextPlateOp = plateHidden ? '0' : plateOp.toFixed(3);
    const nextPlateVis = plateHidden ? 'hidden' : 'visible';
    if (nextPlateOp !== lastPlateOp) {
      els.plate.style.opacity = nextPlateOp;
      lastPlateOp = nextPlateOp;
    }
    if (nextPlateVis !== lastPlateVis) {
      els.plate.style.visibility = nextPlateVis;
      lastPlateVis = nextPlateVis;
    }

    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);

    if (land <= 0.0001) {
      ctx.fillStyle = BG_COLOR;
      ctx.fillRect(0, 0, W, H);

      const drew = drawClipAtTime(ctx, clip, clipTime, fx, fy, fw, fh, 1, false);
      if (!drew && startStillReady) {
        drawFrame(ctx, startStill, fx, fy, fw, fh, 1, false);
      }

      if (seamPrev && seamPrev.alpha > 0.001) {
        drawClipAtTime(ctx, seamPrev.clip, seamPrev.t, fx, fy, fw, fh, seamPrev.alpha, false);
      }

      applySideAndBottomFeather(ctx, fx, fy, fw, fh);
    } else {
      // Landing on the TRUFFLE plinth: clear canvas so plate shows cleanly behind the masked dripping burger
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

      const landSrc = getLandingBitmap();

      if (maskCtx && landSrc) {
        maskCtx.setTransform(dpr, 0, 0, dpr, 0, 0);
        maskCtx.clearRect(0, 0, W, H);
        maskCtx.globalCompositeOperation = 'source-over';
        maskCtx.drawImage(landSrc, dx, dy, dw, dh);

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

        ctx.drawImage(maskCanvas, 0, 0, maskCanvas.width, maskCanvas.height, 0, 0, W, H);
      }
    }

    // UI timing over scroll (skip transform writes when hidden for buttery mobile scroll)
    const s1Op = 1 - smoothstep(seg(s, 0.02, 0.085));
    setVis(els.s1a, s1Op);
    setVis(els.s1b, s1Op);
    if (s1Op > 0.001) {
      const s1Drift = seg(s, 0, 0.1) * 60 * u;
      const t1 = `translateY(${-s1Drift}px)`;
      els.s1a.style.transform = t1;
      els.s1b.style.transform = t1;
    }

    const s2In = smoothstep(seg(s, 0.06, 0.12));
    const s2Out = 1 - smoothstep(seg(s, 0.6, 0.72));
    const s2Op = s2In * s2Out;
    setVis(els.s2t, s2Op);
    if (s2Op > 0.001) {
      const s2Rise = (1 - easeOutCubic(seg(s, 0.06, 0.13))) * 26 * u;
      const s2ExitY = -easeInOutCubic(seg(s, 0.6, 0.72)) * 0.28 * H;
      els.s2t.style.transform = `translate(-50%, ${s2Rise + s2ExitY}px)`;
    }

    const labOut = 1 - smoothstep(seg(s, 0.555, 0.585));
    els.labEls.forEach((el, i) => {
      const p = seg(s, 0.36 + 0.012 * i, 0.4 + 0.012 * i);
      const labOp = smoothstep(p) * labOut;
      setVis(el, labOp);
      if (labOp > 0.001) {
        const line = els.labLines[i];
        if (line) {
          const lenScale = 0.2 + 0.8 * easeOutCubic(p);
          line.style.transform = `scaleX(${lenScale.toFixed(4)})`;
        }
      }
    });

    const arrowOp = smoothstep(seg(s, 0.1, 0.14)) * (1 - smoothstep(seg(s, 0.58, 0.66)));
    setVis(els.prevBtn, arrowOp);
    setVis(els.nextBtn, arrowOp);

    const dashOp = 1 - smoothstep(seg(s, 0.68, 0.76));
    setVis(els.dash, dashOp);
    const activeDash = s < 0.08 ? 0 : 1;
    if (activeDash !== lastActiveDash) {
      lastActiveDash = activeDash;
      els.dashButtons.forEach((btn, i) => {
        btn.classList.toggle('on', i === activeDash);
      });
    }

    const s3p = seg(s, 0.8, 0.88);
    const s3Op = smoothstep(s3p);
    setVis(els.s3t, s3Op);
    if (s3Op > 0.001) {
      const s3Rise = (1 - easeOutCubic(s3p)) * 30 * u;
      els.s3t.style.transform = `translateY(${s3Rise}px)`;
    }

    els.tagEls.forEach((el, i) => {
      const tp = seg(s, 0.83 + 0.01 * i, 0.89 + 0.01 * i);
      const tOp = smoothstep(tp);
      setVis(el, tOp);
      if (tOp > 0.001) {
        const rise = (1 - easeOutCubic(tp)) * 10;
        el.style.transform = `translate(-50%, ${rise}px)`;
      }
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
  window.addEventListener('orientationchange', resize);
  let ro: ResizeObserver | null = null;
  if (typeof ResizeObserver !== 'undefined') {
    try {
      ro = new ResizeObserver(() => resize());
      ro.observe(els.stage);
    } catch {
      ro = null;
    }
  }
  initLenis();
  void startLoadSequence().catch(() => {
    enableVideoFallback();
  });
  rafId = requestAnimationFrame(loop);

  return () => {
    destroyed = true;
    cancelAnimationFrame(rafId);
    window.clearInterval(lenisPollTimer);
    window.removeEventListener('resize', resize);
    window.removeEventListener('orientationchange', resize);
    ro?.disconnect();
    els.prevBtn.removeEventListener('click', onPrev);
    els.nextBtn.removeEventListener('click', onNext);
    els.dashButtons.forEach((btn, i) => btn.removeEventListener('click', dashHandlers[i]));
    if (lenis) {
      lenis.destroy();
      lenis = null;
    }
    workers.forEach((w) => w.terminate());
    workers.length = 0;
    workerUrls.forEach((url) => URL.revokeObjectURL(url));
    workerUrls.length = 0;
    for (const bmp of lru.values()) {
      bmp.close();
    }
    lru.clear();
    if (pinned.A_last) pinned.A_last.close();
    if (pinned.B_last) pinned.B_last.close();
    if (pinned.C_final) pinned.C_final.close();
    Object.values(fallbackVideos).forEach((v) => {
      if (v) {
        v.pause();
        v.removeAttribute('src');
        v.load();
      }
    });
  };
}
