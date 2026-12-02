import { useQuery } from '@tanstack/react-query';
import { parseSensorCoverageJson } from './sensorCoverageService';

/**
 * バックエンドのセンサー設定を取得し、sensorCoverageService で検証する。
 * 呼び出し側は query.data を2D・3Dの描画に渡し、同じ取得結果を SensorPanel の状態表示にも使う。
 */
export function useSensors() {
  return useQuery({
    queryKey: ['sensor-coverage'],
    queryFn: async ({ signal }) => {
      const response = await fetch('/map/sensors.json', { signal });
      if (!response.ok) throw new Error('センサーのデータを取得できませんでした。');
      return parseSensorCoverageJson(await response.text()).sensors;
    },
    // 起動中は固定のサンプルとして扱い、画面に戻ったときの自動再取得を抑える。
    staleTime: Infinity,
  });
}
