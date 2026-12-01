/** 既定の吹き出し。見た目は maps.css の CSS 変数（--maps-popup-*）で調整できる */
export function DefaultPopup({ title, description }: { title: string; description?: string }) {
  return (
    <div className="maps-popup" role="status">
      <div className="maps-popup-title">{title}</div>
      {description && <div className="maps-popup-description">{description}</div>}
    </div>
  );
}
