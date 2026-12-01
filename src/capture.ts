import { desktopCapturer, Display, nativeImage, NativeImage } from 'electron';
import { fitSize, maskZones, Rect, Size } from './core';
import * as store from './store';

export interface Shot {
  image: NativeImage; // full resolution, private zones already painted over
  sent: Size;         // size of the image Claude sees; its coordinates use this space
}

export const zonesFor = async (d: Display): Promise<Rect[]> => (await store.get<Record<string, Rect[]>>('zones'))?.[d.id] ?? [];

export async function saveZones(d: Display, zones: Rect[]): Promise<void> {
  await store.set('zones', { ...((await store.get<Record<string, Rect[]>>('zones')) ?? {}), [d.id]: zones });
}

export async function capture(display: Display): Promise<Shot> {
  const full = {
    width: Math.round(display.size.width * display.scaleFactor),
    height: Math.round(display.size.height * display.scaleFactor),
  };
  const sources = await desktopCapturer.getSources({ types: ['screen'], thumbnailSize: full });
  // Some systems leave display_id empty. Then take the screen whose shape matches, never just the first one:
  // with two monitors that may be the other screen, and every pointer would land in the wrong place.
  const off = (s: Electron.DesktopCapturerSource) => { const z = s.thumbnail.getSize(); return Math.abs(z.width / z.height - full.width / full.height); };
  const src = sources.find((s) => s.display_id === String(display.id)) ?? [...sources].sort((a, b) => off(a) - off(b))[0];
  if (!src || src.thumbnail.isEmpty()) {
    throw new Error('screen-permission'); // macOS: Screen Recording not granted yet
  }
  const { width, height } = src.thumbnail.getSize();
  const bitmap = src.thumbnail.toBitmap();
  maskZones(bitmap, width, height, await zonesFor(display));
  return { image: nativeImage.createFromBitmap(bitmap, { width, height }), sent: fitSize(width, height) };
}

const toBlock = (img: NativeImage) => ({
  type: 'image' as const,
  source: { type: 'base64' as const, media_type: 'image/jpeg' as const, data: img.toJPEG(75).toString('base64') },
});

export const screenshotBlock = (s: Shot) => toBlock(s.image.resize({ ...s.sent, quality: 'good' }));

// zoom: region is [x0, y0, x1, y1] in sent-screenshot pixels; crop from the full-resolution image.
export function zoomBlock(s: Shot, region: number[]) {
  const full = s.image.getSize();
  const k = full.width / s.sent.width;
  const [x0, y0, x1, y1] = region.map((v) => Math.round(v * k));
  const rect = {
    x: Math.max(0, Math.min(x0, x1)), y: Math.max(0, Math.min(y0, y1)),
    width: Math.max(1, Math.abs(x1 - x0)), height: Math.max(1, Math.abs(y1 - y0)),
  };
  const crop = s.image.crop(rect);
  const out = fitSize(rect.width, rect.height);
  return toBlock(crop.resize({ ...out, quality: 'good' }));
}

