import { createContext, useCallback, useContext, useMemo, useRef, useState, type ReactNode } from 'react';
import type { MapMode, MapView } from '../core/types';

/** useMap() で使える地図の操作 */
export interface MapController {
  /** 表示中の 2D/3D */
  mode: MapMode;
  /** 2D/3D を切り替える（画面の切り替えボタンから呼ぶ）。一時的な切り替えは取り消す */
  setMode: (mode: MapMode) => void;
  /** 一時的に切り替えているときの、戻す先の表示。切り替えていなければ null */
  returnMode: MapMode | null;
  /** 一時的に切り替える（例: 地図で位置を指定するあいだ 2D にする）。restoreMode() で元に戻す */
  switchModeTemporarily: (mode: MapMode) => void;
  /** 一時的な切り替えの前の表示に戻す。切り替えていなければ何もしない */
  restoreMode: () => void;
  /** 指定した地点を地図の中心にする。ズームと向きは省略すると今のまま */
  focus: (center: [number, number], options?: Partial<Omit<MapView, 'center'>>) => void;
  /** 今の表示位置 */
  getView: () => MapView;
}

/** MapCanvas が使う内部の値 */
interface MapContextValue extends MapController {
  defaultView: MapView;
  /** 移動を頼まれた表示位置 */
  requestedView: MapView | undefined;
  reportView: (view: MapView) => void;
}

const MapContext = createContext<MapContextValue | null>(null);

/** 既定の表示位置：東京駅周辺 */
const FALLBACK_VIEW: MapView = { center: [139.7671, 35.6812], zoom: 15, heading: 0 };

export interface MapProviderProps {
  children: ReactNode;
  /** 初期の 2D/3D。既定は '2d' */
  defaultMode?: MapMode;
  /** 2D/3D が変わったときに呼ばれる（画面の切り替えボタン、一時的な切り替えのどちらでも） */
  onModeChange?: (mode: MapMode) => void;
  /** 初期表示位置 */
  defaultView?: MapView;
  /** 地図の移動が終わったときに呼ばれる */
  onViewChange?: (view: MapView) => void;
}

/**
 * 地図の状態（2D/3D・表示位置）を持ち、画面全体で共有する。
 * 地図（MapCanvas）と、地図を操作するパネル（useMap() や usePointEditor() を使うもの）の両方を、この中に置く。
 */
export function MapProvider({
  children,
  defaultMode = '2d',
  onModeChange,
  defaultView = FALLBACK_VIEW,
  onViewChange,
}: MapProviderProps) {
  const [mode, setModeState] = useState<MapMode>(defaultMode);
  const [returnMode, setReturnMode] = useState<MapMode | null>(null);
  const [requestedView, setRequestedView] = useState<MapView | undefined>(undefined);
  const currentView = useRef<MapView>(defaultView);

  const onModeChangeRef = useRef(onModeChange);
  onModeChangeRef.current = onModeChange;
  const onViewChangeRef = useRef(onViewChange);
  onViewChangeRef.current = onViewChange;

  const changeMode = useCallback((next: MapMode) => {
    setModeState(next);
    onModeChangeRef.current?.(next);
  }, []);

  const setMode = useCallback(
    (next: MapMode) => {
      // 画面側の切り替えを優先し、一時的な切り替えは元に戻さない
      setReturnMode(null);
      if (next !== mode) changeMode(next);
    },
    [mode, changeMode],
  );

  const switchModeTemporarily = useCallback(
    (target: MapMode) => {
      if (mode === target) return;
      const returnTo = returnMode ?? mode;
      setReturnMode(target === returnTo ? null : returnTo);
      changeMode(target);
    },
    [mode, returnMode, changeMode],
  );

  const restoreMode = useCallback(() => {
    if (!returnMode) return;
    setReturnMode(null);
    changeMode(returnMode);
  }, [returnMode, changeMode]);

  const focus = useCallback((center: [number, number], options?: Partial<Omit<MapView, 'center'>>) => {
    setRequestedView({
      ...currentView.current,
      ...options,
      center,
    });
  }, []);

  const getView = useCallback(() => currentView.current, []);

  const reportView = useCallback((view: MapView) => {
    currentView.current = view;
    onViewChangeRef.current?.(view);
  }, []);

  const value = useMemo<MapContextValue>(
    () => ({
      mode,
      setMode,
      returnMode,
      switchModeTemporarily,
      restoreMode,
      focus,
      getView,
      defaultView,
      requestedView,
      reportView,
    }),
    [mode, setMode, returnMode, switchModeTemporarily, restoreMode, focus, getView, defaultView, requestedView, reportView],
  );

  return <MapContext.Provider value={value}>{children}</MapContext.Provider>;
}

/** 内部用（MapCanvas など） */
export function useMapContext(): MapContextValue {
  const value = useContext(MapContext);
  if (!value) throw new Error('地図の部品は <MapProvider> の中で使ってください');
  return value;
}

/** 地図を操作する（2D/3D の切り替え、指定した地点への移動など）。<MapProvider> の中で使う */
export function useMap(): MapController {
  return useMapContext();
}
