import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import { useLatest } from '../../core/engineHooks';
import type { MapFeatureCollection, MapLayer } from '../../core/types';
import { useMapLayers, useMapOverlay } from '../../map/MapCanvas';
import { DefaultContextMenu, DefaultCopyNotice } from './DefaultContextMenu';
import { formatMeasureResult, northOf, type MapPosition } from './types';
import type { MapContextMenu } from './useMapContextMenu';

export interface MapContextMenuLayerProps {
  /** useMapContextMenu() の戻り値 */
  contextMenu: MapContextMenu;
  /** 測定の線と点の色 */
  color?: string;
  /** 角度の測定で、起点から真北へ引く線の色 */
  northColor?: string;
  /** メニューの中身。省略時は DefaultContextMenu。メニューを出す位置（右クリックした位置）は MapContextMenuLayer が決める */
  renderMenu?: (contextMenu: MapContextMenu) => ReactNode;
  /** 緯度・経度をコピーしたとき（copied があるとき）の通知。null を返すと出さない。省略時は DefaultCopyNotice（地図の上端に出す） */
  renderCopyNotice?: (contextMenu: MapContextMenu) => ReactNode;
}

const MEASURE_LAYER = 'context-menu-measure';
/** メニューを地図の端から離す余白（px） */
const EDGE = 4;

/**
 * 地図の右クリックでメニューを出し、測定の線と結果を地図に表示する。<MapCanvas> の中に、ほかのレイヤーより後に置く。
 * 右クリックしたのがマーカー（点の地物）ならマーカーの位置を、そうでなければ右クリックした位置を起点にする
 */
export function MapContextMenuLayer({
  contextMenu,
  color = '#212121',
  northColor = '#546e7a',
  renderMenu,
  renderCopyNotice,
}: MapContextMenuLayerProps) {
  const { menu, measurement, measuring, result, pointer, disabled } = contextMenu;
  const overlay = useMapOverlay();
  const menuRef = useRef<HTMLDivElement>(null);

  const layers = useMemo<MapLayer[]>(() => {
    if (!measurement) return [];
    const { kind, origin } = measurement;
    const end: MapPosition | null = measurement.target ?? (pointer ? [pointer[0], pointer[1], 0] : null);
    const label = result ? formatMeasureResult(kind, result) : undefined;
    const data: MapFeatureCollection = { type: 'FeatureCollection', features: [] };
    if (end && result) {
      if (kind === 'bearing') {
        // 角度の基準（真北）を、起点から測る線と同じ長さで引く
        data.features.push({
          type: 'Feature',
          properties: { stroke: northColor, 'stroke-width': 2 },
          geometry: { type: 'LineString', coordinates: [origin, [...northOf(origin, result.groundDistance), origin[2]]] },
        });
      }
      data.features.push({
        type: 'Feature',
        properties: { stroke: color, 'stroke-width': 3 },
        geometry: { type: 'LineString', coordinates: [origin, end] },
      });
    }
    data.features.push({
      type: 'Feature',
      properties: { 'marker-color': color, 'marker-size': 'small' },
      geometry: { type: 'Point', coordinates: origin },
    });
    if (end) {
      data.features.push({
        type: 'Feature',
        properties: { 'marker-color': color, 'marker-size': 'small', ...(label ? { label } : {}) },
        geometry: { type: 'Point', coordinates: end },
      });
    }
    // マウスに合わせて作り直すので live にする
    return [{ id: MEASURE_LAYER, live: true, data }];
  }, [measurement, pointer, result, color, northColor]);

  // メニューを開いているときに地図をクリックしたら、メニューを閉じるだけにする（地物の選択や測定の終点にしない）
  const menuOpen = useRef(false);
  menuOpen.current = menu !== null;
  const swallowClick = useRef(false);
  const closeMenuRef = useLatest(contextMenu.closeMenu);
  useEffect(() => {
    const onPointerDown = (e: PointerEvent) => {
      const target = e.target as Node;
      if (!menuOpen.current || menuRef.current?.contains(target)) {
        swallowClick.current = false;
        return;
      }
      swallowClick.current = !!overlay?.contains(target) && e.button === 0;
      closeMenuRef.current();
    };
    document.addEventListener('pointerdown', onPointerDown, true);
    return () => document.removeEventListener('pointerdown', onPointerDown, true);
  }, [overlay, closeMenuRef]);

  useMapLayers(
    layers,
    {
      onMapContextMenu: (e) => contextMenu.openMenu(e),
      onMapClick: (e) => {
        if (swallowClick.current) {
          swallowClick.current = false;
          return true;
        }
        if (disabled || !measuring) return false;
        if (e.coordinates) contextMenu.setTarget(e.coordinates);
        return true;
      },
      onPointerMove: (c) => {
        if (measuring && !disabled) contextMenu.movePointer(c);
      },
      onViewChange: () => {
        if (menuOpen.current) contextMenu.closeMenu();
      },
      // 測定の点は吹き出しを出さない
      renderPopup: () => null,
    },
    measuring && !disabled ? 'crosshair' : undefined,
  );

  // メニューが地図からはみ出さないよう、右端・下端では左・上に出す
  useLayoutEffect(() => {
    const el = menuRef.current;
    if (!el || !overlay || !menu) return;
    const { clientWidth: width, clientHeight: height } = overlay;
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    const left = menu.x + w + EDGE > width ? Math.max(EDGE, menu.x - w) : menu.x;
    const top = menu.y + h + EDGE > height ? Math.max(EDGE, menu.y - h) : menu.y;
    el.style.left = `${left}px`;
    el.style.top = `${top}px`;
  }, [menu, overlay]);

  if (!overlay) return null;
  const notice =
    contextMenu.copied &&
    (renderCopyNotice ? renderCopyNotice(contextMenu) : <DefaultCopyNotice contextMenu={contextMenu} />);
  return createPortal(
    <>
      {menu && (
        <div
          ref={menuRef}
          className="maps-menu-anchor"
          style={{ left: menu.x, top: menu.y }}
          onContextMenu={(e) => e.preventDefault()}
        >
          {renderMenu ? renderMenu(contextMenu) : <DefaultContextMenu contextMenu={contextMenu} />}
        </div>
      )}
      {notice && <div className="maps-notice-anchor">{notice}</div>}
    </>,
    overlay,
  );
}
