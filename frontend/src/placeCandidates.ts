import type { PlaceInput, PlaceSummary } from './places';

export type PlaceCandidate = { id: string; input: PlaceInput };

// bmap-poc の「リストから選択」で使うサンプル地点。
const samplePoints = [
  ['nijubashimae', '二重橋前駅', '千代田区丸の内', 139.7614, 35.6806],
  ['hibiya', '日比谷駅', '千代田区有楽町', 139.7597, 35.6748],
  ['takebashi', '竹橋駅', '千代田区一ツ橋', 139.7576, 35.6906],
  ['mitsukoshimae', '三越前駅', '中央区日本橋室町', 139.7735, 35.6873],
  ['kyobashi', '京橋駅', '中央区京橋', 139.7700, 35.6767],
  ['takaracho', '宝町駅', '中央区京橋', 139.7717, 35.6752],
  ['ginza-itchome', '銀座一丁目駅', '中央区銀座', 139.7671, 35.6744],
  ['kayabacho', '茅場町駅', '中央区日本橋茅場町', 139.7799, 35.6797],
] as const;

export const placeCandidates: PlaceCandidate[] = samplePoints.map(([id, name, memo, longitude, latitude]) => ({
  id, input: { name, memo, longitude, latitude, category: 'sightseeing' },
}));

export function getAddedCandidateIds(places: PlaceSummary[]) {
  // APIの場所IDは登録時に払い出されるので、候補は名前と位置で照合する。
  return new Set(placeCandidates.filter(({ input }) => places.some((place) =>
    place.name === input.name && place.latitude === input.latitude && place.longitude === input.longitude,
  )).map(({ id }) => id));
}
