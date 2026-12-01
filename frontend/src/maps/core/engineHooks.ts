import { useEffect, useRef } from 'react';
import type { MapView } from './types';
import { isSameView } from './viewConversion';

/** 常に最新の値を指す ref（コールバックをエフェクトの依存に入れないために使う） */
export function useLatest<T>(value: T) {
  const ref = useRef(value);
  ref.current = value;
  return ref;
}

/**
 * view の値が変わったときだけ apply を呼ぶ。
 * マウント時（初期位置は initialView で決まる）と、地図自身が報告した位置と同じときは呼ばない。
 */
export function useRequestedView(
  view: MapView | undefined,
  lastReported: { current: MapView | undefined },
  apply: (view: MapView) => void,
) {
  const previous = useRef(view);
  const applyRef = useLatest(apply);
  useEffect(() => {
    if (!view || view === previous.current) return;
    previous.current = view;
    if (lastReported.current && isSameView(view, lastReported.current)) return;
    applyRef.current(view);
  }, [view, lastReported, applyRef]);
}
