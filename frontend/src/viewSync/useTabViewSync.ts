import { useCallback, useEffect, useRef } from 'react';
import { z } from 'zod';
import type { MapViewHandle, ViewSnapshot } from '../maps';

const CHANNEL_NAME = 'webapp-3d:view-sync';
const vector = z.tuple([z.number(), z.number(), z.number()]);
const unitVector = vector.refine((v) => Math.abs(Math.hypot(...v) - 1) < 0.001);
const camera = z.object({ position: vector, direction: unitVector, up: unitVector })
  .refine(({ direction, up }) => Math.abs(direction[0] * up[0] + direction[1] * up[1] + direction[2] * up[2]) < 0.001);
const view = z.object({
  center: z.tuple([z.number().min(-180).max(180), z.number().min(-90).max(90)]),
  zoom: z.number(),
  heading: z.number(),
  pitch: z.number().optional(),
});
const messageSchema = z.object({
  version: z.literal(1),
  snapshot: z.discriminatedUnion('mode', [
    z.object({ mode: z.literal('2d'), view }),
    z.object({ mode: z.literal('3d'), view, camera }),
  ]),
});

/** 開いているタブの間で、ボタンを押した時点の視点を一度だけ共有する。 */
export function useTabViewSync() {
  const map = useRef<MapViewHandle | null>(null);
  const pending = useRef<ViewSnapshot | undefined>(undefined);
  const channel = useRef<BroadcastChannel | null>(null);
  const supported = typeof BroadcastChannel !== 'undefined';

  const registerMap = useCallback((handle: MapViewHandle | null) => {
    map.current = handle;
    // 受信側が地図を読み込み中なら、最後に受け取った視点を初期化後に適用する。
    if (handle && pending.current) {
      const snapshot = pending.current;
      pending.current = undefined;
      handle.apply(snapshot);
    }
  }, []);

  useEffect(() => {
    if (!supported) return;
    const transport = new BroadcastChannel(CHANNEL_NAME);
    channel.current = transport;
    transport.onmessage = (event: MessageEvent<unknown>) => {
      const parsed = messageSchema.safeParse(event.data);
      if (!parsed.success) return;
      const { snapshot } = parsed.data;
      if (map.current) map.current.apply(snapshot);
      else pending.current = snapshot;
    };
    return () => {
      channel.current = null;
      transport.close();
    };
  }, [supported]);

  function sendView() {
    const snapshot = map.current?.read();
    if (!channel.current || !snapshot) return false;
    channel.current.postMessage({ version: 1, snapshot } satisfies z.input<typeof messageSchema>);
    return true;
  }

  return { registerMap, sendView, supported };
}
