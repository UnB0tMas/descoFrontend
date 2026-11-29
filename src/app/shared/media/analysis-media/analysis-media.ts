import { ChangeDetectionStrategy, Component, ElementRef, OnDestroy, ViewChild, signal, inject } from '@angular/core';

import { CameraService } from '../../../core/browser/camera.service';

export interface MediaBox { caja: number[]; etiqueta: string; alerta?: boolean; }

/** Captura y representación exacta de un fotograma; independiente del análisis de negocio. */
@Component({ selector: 'app-analysis-media', standalone: true, templateUrl: './analysis-media.html',
  styleUrl: './analysis-media.css', changeDetection: ChangeDetectionStrategy.OnPush })
export class AnalysisMediaComponent implements OnDestroy {
  @ViewChild('video', { static: true }) private video!: ElementRef<HTMLVideoElement>;
  @ViewChild('result', { static: true }) private result!: ElementRef<HTMLCanvasElement>;
  readonly active = signal(false);
  readonly hasResult = signal(false);
  private readonly camera = inject(CameraService);
  private stream?: MediaStream;
  private lastMediaTime = -1;
  private epoch = 0;

  async start(): Promise<void> {
    this.stop();
    const epoch = this.epoch;
    const stream = await this.camera.open({ audio: false, video: {
      facingMode: { ideal: 'environment' }, width: { ideal: 1920 }, height: { ideal: 1080 },
    }});
    if (epoch !== this.epoch) { this.camera.stop(stream); return; }
    this.stream = stream;
    try { this.video.nativeElement.srcObject = stream; await this.video.nativeElement.play(); this.active.set(true); }
    catch (error) { this.stop(); throw error; }
  }

  stop(): void {
    this.epoch++;
    this.camera.stop(this.stream); this.stream = undefined; this.lastMediaTime = -1;
    if (this.video) this.video.nativeElement.srcObject = null;
    this.active.set(false);
  }

  private encode(source: CanvasImageSource, width: number, height: number, limit: number, quality: number): Promise<Blob> {
    if (!width || !height) return Promise.reject(new Error('Empty image'));
    const scale = Math.min(1, limit / Math.max(width, height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.round(width * scale); canvas.height = Math.round(height * scale);
    const context = canvas.getContext('2d');
    if (!context) return Promise.reject(new Error('Canvas unavailable'));
    context.drawImage(source, 0, 0, canvas.width, canvas.height);
    return new Promise((resolve, reject) => canvas.toBlob(blob => {
      if (!blob || blob.size > 4 * 1024 * 1024) reject(new Error('Image size')); else resolve(blob);
    }, 'image/jpeg', quality));
  }

  async capture(limit: number, quality: number): Promise<Blob> {
    const v = this.video.nativeElement;
    const epoch = this.epoch;
    // Esperar un fotograma presentado por la cámara, no repetir el último disponible.
    if (typeof v.requestVideoFrameCallback === 'function') {
      await new Promise<void>((resolve, reject) => {
        const callback = v.requestVideoFrameCallback((_now, metadata) => {
          clearTimeout(timer);
          if (epoch !== this.epoch || metadata.mediaTime === this.lastMediaTime) reject(new Error('Camera changed'));
          else { this.lastMediaTime = metadata.mediaTime; resolve(); }
        });
        const timer = setTimeout(() => { v.cancelVideoFrameCallback(callback); reject(new Error('Camera timeout')); }, 2500);
      });
    } else {
      // Fallback para navegadores sin requestVideoFrameCallback.
      const until = performance.now() + 2500;
      while (v.currentTime === this.lastMediaTime || v.readyState < 2) {
        if (epoch !== this.epoch || performance.now() > until) throw new Error('Camera unavailable');
        await new Promise<void>(resolve => setTimeout(resolve, 40));
      }
      this.lastMediaTime = v.currentTime;
    }
    if (epoch !== this.epoch || !this.active()) throw new Error('Camera changed');
    return this.encode(v, v.videoWidth, v.videoHeight, limit, quality);
  }

  async photo(file: File): Promise<Blob> {
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type) || file.size > 20 * 1024 * 1024)
      throw new Error('Image format');
    const bitmap = await createImageBitmap(file);
    try { return await this.encode(bitmap, bitmap.width, bitmap.height, 1920, .9); }
    finally { bitmap.close(); }
  }

  async draw(blob: Blob, width: number, height: number, boxes: MediaBox[]): Promise<void> {
    const epoch = this.epoch;
    const bitmap = await createImageBitmap(blob);
    try {
      if (epoch !== this.epoch || !this.result) return;
      const canvas = this.result.nativeElement; canvas.width = width; canvas.height = height;
      const ctx = canvas.getContext('2d'); if (!ctx) return;
      ctx.drawImage(bitmap, 0, 0, width, height);
      const font = Math.max(14, Math.round(width / 75));
      ctx.font = `600 ${font}px sans-serif`; ctx.lineWidth = Math.max(2, width / 500);
      for (const box of boxes) {
        const [x1, y1, x2, y2] = box.caja;
        if (![x1, y1, x2, y2].every(Number.isFinite)) continue;
        const color = box.alerta ? '#f59e0b' : '#22c55e';
        ctx.strokeStyle = color; ctx.strokeRect(x1, y1, x2 - x1, y2 - y1);
        const label = box.etiqueta; const y = Math.max(font + 5, y1);
        ctx.fillStyle = '#111827'; ctx.fillRect(x1, y - font - 5, ctx.measureText(label).width + 8, font + 6);
        ctx.fillStyle = color; ctx.fillText(label, x1 + 4, y - 4);
      }
      this.hasResult.set(true);
    } finally { bitmap.close(); }
  }
  clear(): void { this.hasResult.set(false); }
  ngOnDestroy(): void { this.stop(); }
}
