import { useEffect, useMemo, useRef, useState } from 'react';
import { useLatest } from '../../core/engineHooks';
import type { MapClickEvent } from '../../core/types';
import { useMap } from '../../map/MapProvider';
import {
  formatLatLon,
  measureBetween,
  type ContextMenuTarget,
  type CopiedCoordinates,
  type MapPosition,
  type MeasureKind,
  type MeasureResult,
  type Measurement,
} from './types';

export interface MapContextMenuOptions {
  /**
   * true のあいだは右クリックのメニューを出さない（ほかの機能で地図を操作しているとき。例 usePointEditor の placing）。
   * true になったときは、開いているメニューと、終点を決める前の測定をやめる（決まった測定はそのまま表示する）
   */
  disabled?: boolean;
  /** 測定の終点が決まったとき */
  onMeasure?: (measurement: Measurement & { target: MapPosition }, result: MeasureResult) => void;
  /** 緯度・経度をコピーしたとき（ok が false はコピーできなかった） */
  onCopy?: (copied: CopiedCoordinates) => void;
}

/** useMapContextMenu() が返す状態と操作。右クリックのメニューと地図のレイヤーは MapContextMenuLayer が表示する */
export interface MapContextMenu {
  // ---- メニュー ----
  /** 開いているメニュー。閉じているときは null */
  menu: ContextMenuTarget | null;
  /** 右クリックの位置でメニューを開く（MapContextMenuLayer が呼ぶ）。disabled のときは開かずに false を返す */
  openMenu: (event: MapClickEvent) => boolean;
  closeMenu: () => void;
  /** 右クリックを受け付けないか（options.disabled） */
  disabled: boolean;

  // ---- 緯度・経度のコピー ----
  /** メニューの位置の緯度・経度（「35.681200, 139.767100」）をクリップボードにコピーし、メニューを閉じる */
  copyCoordinates: () => void;
  /** 直前のコピー（通知の表示用）。コピーできたときは数秒で null に戻る */
  copied: CopiedCoordinates | null;
  dismissCopied: () => void;

  // ---- 測定 ----
  /** 表示中の測定（1 件だけ）。測っていないときは null */
  measurement: Measurement | null;
  /** 終点を決めている最中か（地図のクリックを測定に使う） */
  measuring: boolean;
  /** 結果。終点を決めている最中は、マウスの位置までの値 */
  result: MeasureResult | null;
  /** 線を伸ばしている先（終点を決めている最中のマウスの位置 [経度, 緯度]） */
  pointer: [number, number] | null;
  /** メニューの位置を起点に測定を始める（前の測定は消す）。メニューは閉じる */
  startMeasure: (kind: MeasureKind) => void;
  /** 終点を決める */
  setTarget: (coordinates: [number, number]) => void;
  /** 終点を決めている最中に、マウスの位置を伝える（線を伸ばす） */
  movePointer: (coordinates: [number, number] | null) => void;
  /** 測定をやめ、メニューも閉じる（Esc キーでも呼ぶ） */
  clear: () => void;
}

/** クリップボードに書き込む。navigator.clipboard（HTTPS か localhost のみ）が使えないときは古い方法を試す */
async function writeClipboard(text: string): Promise<boolean> {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    // 許可されていないときなど。下の方法を試す
  }
  try {
    const textarea = document.createElement('textarea');
    textarea.value = text;
    textarea.setAttribute('readonly', '');
    textarea.style.position = 'fixed';
    textarea.style.opacity = '0';
    document.body.appendChild(textarea);
    textarea.select();
    const ok = document.execCommand('copy');
    textarea.remove();
    return ok;
  } catch {
    return false;
  }
}

/** コピーできたときの通知を出しておく時間（ms） */
const COPIED_NOTICE_MS = 2500;

/**
 * 地図の右クリックのメニュー（緯度・経度のコピー、距離・角度の測定）の状態と操作（見た目は持たない）。
 * 地図には <MapContextMenuLayer contextMenu={...} /> を置く。<MapProvider> の中で使う
 */
export function useMapContextMenu({ disabled = false, onMeasure, onCopy }: MapContextMenuOptions = {}): MapContextMenu {
  const map = useMap();
  const [menu, setMenu] = useState<ContextMenuTarget | null>(null);
  const [measurement, setMeasurement] = useState<Measurement | null>(null);
  const [pointer, setPointer] = useState<[number, number] | null>(null);
  const [copied, setCopied] = useState<CopiedCoordinates | null>(null);
  const measuring = measurement !== null && measurement.target === null;

  const onMeasureRef = useLatest(onMeasure);
  const onCopyRef = useLatest(onCopy);

  const clear = () => {
    setMenu(null);
    setMeasurement(null);
    setPointer(null);
  };

  // ほかの機能で地図を操作し始めたら、メニューと終点を決める前の測定をやめる
  useEffect(() => {
    if (!disabled) return;
    setMenu(null);
    setMeasurement((m) => (m && m.target === null ? null : m));
    setPointer(null);
  }, [disabled]);

  // 2D/3D を切り替えたら、メニューを閉じる（画面上の位置が変わるため）
  useEffect(() => setMenu(null), [map.mode]);

  // Esc でメニューと測定をやめる
  const active = menu !== null || measurement !== null;
  useEffect(() => {
    if (!active) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      setMenu(null);
      setMeasurement(null);
      setPointer(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [active]);

  // コピーできた通知は少しで消す（できなかったときは、手でコピーしてもらうために残す）
  useEffect(() => {
    if (!copied?.ok) return;
    const timer = window.setTimeout(() => setCopied(null), COPIED_NOTICE_MS);
    return () => window.clearTimeout(timer);
  }, [copied]);

  // マウスの動きは 1 フレームに 1 回だけ反映する
  const frame = useRef(0);
  const latestPointer = useRef<[number, number] | null>(null);
  useEffect(() => () => cancelAnimationFrame(frame.current), []);

  const openMenu = (e: MapClickEvent) => {
    if (disabled) return false;
    const fromFeature = e.feature?.position;
    const position: MapPosition | null = fromFeature
      ? fromFeature
      : e.coordinates
        ? [e.coordinates[0], e.coordinates[1], 0]
        : null;
    const name = fromFeature ? e.feature?.properties.name : undefined;
    setMenu({
      position,
      onFeature: !!fromFeature,
      ...(typeof name === 'string' && name ? { featureName: name } : {}),
      x: e.x,
      y: e.y,
    });
    return true;
  };

  const copyCoordinates = () => {
    const position = menu?.position;
    setMenu(null);
    if (!position) return;
    const text = formatLatLon(position);
    void writeClipboard(text).then((ok) => {
      setCopied({ text, ok });
      onCopyRef.current?.({ text, ok });
    });
  };

  const startMeasure = (kind: MeasureKind) => {
    const position = menu?.position;
    setMenu(null);
    if (!position || disabled) return;
    setMeasurement({
      kind,
      origin: position,
      ...(menu?.featureName ? { originName: menu.featureName } : {}),
      target: null,
    });
    setPointer(null);
  };

  const setTarget = (coordinates: [number, number]) => {
    if (!measurement || measurement.target) return;
    const target: MapPosition = [coordinates[0], coordinates[1], 0];
    const done = { ...measurement, target };
    setMeasurement(done);
    setPointer(null);
    onMeasureRef.current?.(done, measureBetween(done.origin, target));
  };

  const movePointer = (coordinates: [number, number] | null) => {
    if (!measuring) return;
    latestPointer.current = coordinates;
    if (frame.current) return;
    frame.current = requestAnimationFrame(() => {
      frame.current = 0;
      setPointer(latestPointer.current);
    });
  };

  // 地図のレイヤーが作り直さずに済むよう、測定と位置が変わったときだけ計算する
  const result = useMemo(() => {
    const end: MapPosition | null = measurement?.target ?? (pointer ? [pointer[0], pointer[1], 0] : null);
    return measurement && end ? measureBetween(measurement.origin, end) : null;
  }, [measurement, pointer]);

  return {
    menu,
    openMenu,
    closeMenu: () => setMenu(null),
    disabled,
    copyCoordinates,
    copied,
    dismissCopied: () => setCopied(null),
    measurement,
    measuring,
    result,
    pointer,
    startMeasure,
    setTarget,
    movePointer,
    clear,
  };
}
