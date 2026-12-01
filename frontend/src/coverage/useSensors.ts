import { useQuery } from '@tanstack/react-query';
import { parseSensorCoverageJson } from './sensorCoverageService';

export function useSensors() {
  return useQuery({
    queryKey: ['sensor-coverage'],
    queryFn: async ({ signal }) => {
      const response = await fetch('/map/sensors.json', { signal });
      if (!response.ok) throw new Error('センサーのデータを取得できませんでした。');
      return parseSensorCoverageJson(await response.text()).sensors;
    },
    staleTime: Infinity,
  });
}
