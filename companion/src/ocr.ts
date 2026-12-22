export const OCR_ASSET_BASE = './ocr/';
export const OCR_WORKER_PATH = './ocr/ocr-worker.js';
export const OCR_REQUIRED_ASSETS = [
  './ocr/ocr-worker.js',
  './ocr/eng.traineddata.gz',
  './ocr/chi_sim.traineddata.gz',
] as const;
export const OCR_ESTIMATED_MB = 12;
export const OCR_LOW_CONFIDENCE_THRESHOLD = 70;

export interface OcrLineConfidence {
  text: string;
  confidence: number; // 0..100
  lowConfidence: boolean;
}

export interface OcrExtractResult {
  text: string;
  meanConfidence: number;
  lines: OcrLineConfidence[];
  hasLowConfidence: boolean;
  durationMs: number;
  engine: 'local_wasm_worker' | 'mock_engine';
}

export interface PreprocessedImage {
  width: number;
  height: number;
  grayscale: Uint8ClampedArray;
  invertedDarkMode: boolean;
}

export interface OcrEngineAdapter {
  readonly engine: OcrExtractResult['engine'];
  init(): Promise<void>;
  recognize(
    image: PreprocessedImage,
  ): Promise<Array<{ text: string; confidence: number }>>;
  dispose(): void;
}

/**
 * Strictly verify an OCR asset URL resolves to the same origin under /ocr/.
 * Blocks external origins, protocol-relative URLs, data: URLs, and path traversal.
 */
export function isSameOriginOcrAsset(
  assetPath: string,
  origin = typeof window !== 'undefined' ? window.location.origin : 'https://companion.local',
): boolean {
  const trimmed = assetPath.trim();
  if (!trimmed || trimmed.startsWith('//')) return false;
  if (/^(?:data|blob|javascript):/i.test(trimmed)) return false;
  if (trimmed.includes('..')) return false;
  try {
    const base = new URL('/app/', origin);
    const resolved = new URL(trimmed, base);
    if (resolved.origin !== base.origin) return false;
    return /(?:^|\/)ocr\/[a-zA-Z0-9._-]+$/.test(resolved.pathname);
  } catch {
    return false;
  }
}

/**
 * Pure in-memory grayscale + adaptive min/max contrast stretch.
 * Automatically inverts dark-mode screenshots (e.g., Cainiao / JD dark receipts)
 * so text renders dark-on-light for higher OCR accuracy. Zero persistence.
 */
export function preprocessImageToGrayscaleContrast(input: {
  data: Uint8ClampedArray;
  width: number;
  height: number;
}): PreprocessedImage {
  const { data, width, height } = input;
  const pixelCount = width * height;
  const gray = new Uint8ClampedArray(pixelCount);

  let sum = 0;
  let min = 255;
  let max = 0;

  for (let i = 0; i < pixelCount; i += 1) {
    const off = i * 4;
    const r = data[off] ?? 0;
    const g = data[off + 1] ?? 0;
    const b = data[off + 2] ?? 0;
    // ITU-R BT.601 luminance
    const luma = Math.round(0.299 * r + 0.587 * g + 0.114 * b);
    gray[i] = luma;
    sum += luma;
    if (luma < min) min = luma;
    if (luma > max) max = luma;
  }

  const mean = pixelCount > 0 ? sum / pixelCount : 255;
  const invertedDarkMode = mean < 105;
  const range = Math.max(1, max - min);

  for (let i = 0; i < pixelCount; i += 1) {
    const stretched = Math.round((((gray[i] ?? 0) - min) / range) * 255);
    gray[i] = invertedDarkMode ? 255 - stretched : stretched;
  }

  return { width, height, grayscale: gray, invertedDarkMode };
}

export interface ImageBitmapLike {
  readonly width: number;
  readonly height: number;
  close(): void;
}

export interface BitmapDecoderDeps {
  createBitmap?: (blob: Blob) => Promise<ImageBitmapLike>;
  extractRgba?: (bitmap: ImageBitmapLike) => {
    data: Uint8ClampedArray;
    width: number;
    height: number;
  };
}

/**
 * Decode an image Blob into a preprocessed grayscale buffer in RAM and ALWAYS
 * release the underlying ImageBitmap via bitmap.close() in a finally block.
 * Zero localStorage / IndexedDB / network persistence.
 */
export async function preprocessImageBlob(
  blob: Blob,
  deps: BitmapDecoderDeps = {},
): Promise<PreprocessedImage> {
  const createBitmapFn =
    deps.createBitmap ??
    ((b: Blob) => {
      if (typeof createImageBitmap !== 'function') {
        throw new Error('image_bitmap_unavailable');
      }
      return createImageBitmap(b) as unknown as Promise<ImageBitmapLike>;
    });

  const extractRgbaFn =
    deps.extractRgba ??
    ((bitmap: ImageBitmapLike) => {
      const maxDim = 1600;
      const scale = Math.min(1, maxDim / Math.max(bitmap.width, bitmap.height, 1));
      const width = Math.max(1, Math.round(bitmap.width * scale));
      const height = Math.max(1, Math.round(bitmap.height * scale));

      if (typeof OffscreenCanvas !== 'undefined') {
        const canvas = new OffscreenCanvas(width, height);
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('canvas_2d_unavailable');
        ctx.drawImage(bitmap as unknown as ImageBitmap, 0, 0, width, height);
        const imageData = ctx.getImageData(0, 0, width, height);
        canvas.width = 0;
        canvas.height = 0;
        return { data: imageData.data, width, height };
      }

      if (typeof document !== 'undefined') {
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        if (!ctx) throw new Error('canvas_2d_unavailable');
        ctx.drawImage(bitmap as unknown as ImageBitmap, 0, 0, width, height);
        const imageData = ctx.getImageData(0, 0, width, height);
        canvas.width = 0;
        canvas.height = 0;
        return { data: imageData.data, width, height };
      }

      throw new Error('canvas_unavailable');
    });

  const bitmap = await createBitmapFn(blob);
  try {
    const rgba = extractRgbaFn(bitmap);
    return preprocessImageToGrayscaleContrast(rgba);
  } finally {
    bitmap.close();
  }
}

export function classifyOcrLines(
  rawLines: ReadonlyArray<{ text: string; confidence: number }>,
  threshold = OCR_LOW_CONFIDENCE_THRESHOLD,
): {
  lines: OcrLineConfidence[];
  hasLowConfidence: boolean;
  meanConfidence: number;
} {
  const lines: OcrLineConfidence[] = rawLines
    .map((l) => ({
      text: l.text.trim(),
      confidence: Math.max(0, Math.min(100, Math.round(l.confidence))),
      lowConfidence: l.confidence < threshold,
    }))
    .filter((l) => l.text.length > 0);

  const hasLowConfidence = lines.some((l) => l.lowConfidence);
  const meanConfidence =
    lines.length > 0
      ? Math.round(
          lines.reduce((sum, l) => sum + l.confidence, 0) / lines.length,
        )
      : 0;

  return { lines, hasLowConfidence, meanConfidence };
}

class SameOriginWasmWorkerAdapter implements OcrEngineAdapter {
  readonly engine = 'local_wasm_worker' as const;
  private worker: Worker | null = null;
  private nextId = 1;
  private readonly pending = new Map<
    number,
    {
      resolve: (lines: Array<{ text: string; confidence: number }>) => void;
      reject: (err: Error) => void;
    }
  >();

  constructor(
    private readonly workerPath = OCR_WORKER_PATH,
    private readonly fetchImpl: typeof fetch = (input, init) =>
      globalThis.fetch(input, init),
  ) {}

  async init(): Promise<void> {
    for (const asset of OCR_REQUIRED_ASSETS) {
      if (!isSameOriginOcrAsset(asset)) {
        throw new Error('ocr_cross_origin_blocked');
      }
    }
    if (!isSameOriginOcrAsset(this.workerPath)) {
      throw new Error('ocr_cross_origin_blocked');
    }
    if (typeof Worker === 'undefined') {
      throw new Error('ocr_assets_unavailable');
    }

    // Probe strictly same-origin worker asset first so missing static packs fail cleanly
    const probe = await this.fetchImpl(this.workerPath, {
      method: 'HEAD',
      credentials: 'omit',
      referrerPolicy: 'no-referrer',
    }).catch(() => null);
    if (!probe || !probe.ok) {
      throw new Error('ocr_assets_unavailable');
    }

    const worker = new Worker(this.workerPath, { type: 'module' });
    worker.addEventListener('message', (event: MessageEvent) => {
      const msg = event.data as {
        id?: number;
        lines?: Array<{ text: string; confidence: number }>;
        error?: string;
      };
      if (typeof msg?.id !== 'number') return;
      const entry = this.pending.get(msg.id);
      if (!entry) return;
      this.pending.delete(msg.id);
      if (msg.error) {
        entry.reject(new Error(msg.error));
      } else {
        entry.resolve(msg.lines ?? []);
      }
    });
    this.worker = worker;
  }

  recognize(
    image: PreprocessedImage,
  ): Promise<Array<{ text: string; confidence: number }>> {
    if (!this.worker) {
      return Promise.reject(new Error('ocr_not_enabled'));
    }
    const id = this.nextId;
    this.nextId += 1;
    // Transfer a fresh copy of the grayscale buffer; never upload or persist it
    const transferable = new Uint8ClampedArray(image.grayscale);
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker!.postMessage(
        {
          id,
          type: 'recognize',
          width: image.width,
          height: image.height,
          grayscale: transferable.buffer,
          assetBase: OCR_ASSET_BASE,
          languages: ['eng', 'chi_sim'],
        },
        [transferable.buffer],
      );
    });
  }

  dispose(): void {
    if (this.worker) {
      this.worker.terminate();
      this.worker = null;
    }
    for (const entry of this.pending.values()) {
      entry.reject(new Error('ocr_disposed'));
    }
    this.pending.clear();
  }
}

export class OcrController {
  private enabled = false;
  private readonly adapter: OcrEngineAdapter;
  private readonly bitmapDeps: BitmapDecoderDeps;

  constructor(options: {
    adapter?: OcrEngineAdapter;
    bitmapDeps?: BitmapDecoderDeps;
  } = {}) {
    this.adapter = options.adapter ?? new SameOriginWasmWorkerAdapter();
    this.bitmapDeps = options.bitmapDeps ?? {};
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  /**
   * Called ONLY on explicit user click ("Enable Offline OCR (~12 MB)").
   * Never auto-downloads models on page load.
   */
  async enableOfflineOcr(): Promise<{ enabled: boolean; error?: string }> {
    if (this.enabled) return { enabled: true };
    try {
      await this.adapter.init();
      this.enabled = true;
      return { enabled: true };
    } catch (err) {
      const code = err instanceof Error ? err.message : 'ocr_assets_unavailable';
      return { enabled: false, error: code };
    }
  }

  async extractTextFromImage(blob: Blob): Promise<OcrExtractResult> {
    if (!this.enabled) {
      throw new Error('ocr_not_enabled');
    }
    const start =
      typeof performance !== 'undefined' ? performance.now() : Date.now();
    const preprocessed = await preprocessImageBlob(blob, this.bitmapDeps);
    const rawLines = await this.adapter.recognize(preprocessed);
    const classified = classifyOcrLines(rawLines);
    const end =
      typeof performance !== 'undefined' ? performance.now() : Date.now();

    return {
      text: classified.lines.map((l) => l.text).join('\n'),
      meanConfidence: classified.meanConfidence,
      lines: classified.lines,
      hasLowConfidence: classified.hasLowConfidence,
      durationMs: Math.max(0, Math.round(end - start)),
      engine: this.adapter.engine,
    };
  }

  dispose(): void {
    this.adapter.dispose();
    this.enabled = false;
  }
}
