/** 緯度・経度の表示桁（小数 6 桁 ≒ 10 cm） */
export const formatCoord = (value: number) => value.toFixed(6);

/** -limit〜limit の数値なら値を、そうでなければ null を返す */
export function parseCoord(text: string, limit: number): number | null {
  if (!text.trim()) return null;
  const value = Number(text);
  return Number.isFinite(value) && Math.abs(value) <= limit ? value : null;
}

/** 高さ（m）の表示（小数 1 桁まで） */
export const formatHeight = (value: number) => String(Math.round(value * 10) / 10);

/** 0 以上の数値なら値を、そうでなければ null を返す */
export function parseHeight(text: string): number | null {
  if (!text.trim()) return null;
  const value = Number(text);
  return Number.isFinite(value) && value >= 0 ? value : null;
}
