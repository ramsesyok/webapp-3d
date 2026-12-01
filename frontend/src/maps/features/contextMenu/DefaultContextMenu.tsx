import { formatLatLon } from './types';
import type { MapContextMenu } from './useMapContextMenu';

/**
 * 既定の右クリックのメニュー。緯度・経度（クリックでコピー）・距離を測る・角度を測る・測定をやめる。
 * 見た目は maps.css の CSS 変数（--maps-popup-* / --maps-menu-*）で調整できる。
 * MapContextMenuLayer の renderMenu で、別のメニューに差し替えられる
 */
export function DefaultContextMenu({ contextMenu }: { contextMenu: MapContextMenu }) {
  const { menu, measurement } = contextMenu;
  if (!menu) return null;
  const { position, featureName } = menu;

  return (
    <div className="maps-menu" role="menu" aria-label="地図のメニュー">
      {featureName && <div className="maps-menu-header">{featureName}</div>}
      <button
        type="button"
        role="menuitem"
        className="maps-menu-item maps-menu-coords"
        disabled={!position}
        title="クリックでコピー"
        onClick={contextMenu.copyCoordinates}
      >
        {position ? formatLatLon(position) : '緯度・経度を取得できません'}
      </button>
      <div className="maps-menu-divider" role="separator" />
      <button
        type="button"
        role="menuitem"
        className="maps-menu-item"
        disabled={!position}
        onClick={() => contextMenu.startMeasure('distance')}
      >
        距離を測る
      </button>
      <button
        type="button"
        role="menuitem"
        className="maps-menu-item"
        disabled={!position}
        onClick={() => contextMenu.startMeasure('bearing')}
      >
        角度を測る（真北から）
      </button>
      {measurement && (
        <button type="button" role="menuitem" className="maps-menu-item" onClick={contextMenu.clear}>
          測定をやめる
        </button>
      )}
    </div>
  );
}

/** 既定の、緯度・経度をコピーしたときの通知。コピーできなかったときは、手で選べるように緯度・経度を出す */
export function DefaultCopyNotice({ contextMenu }: { contextMenu: MapContextMenu }) {
  const { copied } = contextMenu;
  if (!copied) return null;
  return (
    <div className="maps-notice" role="status">
      {copied.ok ? (
        <span>緯度・経度をコピーしました：{copied.text}</span>
      ) : (
        <>
          <span>
            コピーできませんでした。選択してコピーしてください：
            <span className="maps-notice-text">{copied.text}</span>
          </span>
          <button type="button" className="maps-notice-close" aria-label="閉じる" onClick={contextMenu.dismissCopied}>
            ×
          </button>
        </>
      )}
    </div>
  );
}
