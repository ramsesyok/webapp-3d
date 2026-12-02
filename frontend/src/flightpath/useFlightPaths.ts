import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { parseFlightPathFiles } from './flightPathService';

export function useFlightPaths() {
  const query = useQuery({
    queryKey: ['route-files'],
    queryFn: async ({ signal }) => {
      const response = await fetch('/map/paths.json', { signal, cache: 'no-cache' });
      if (!response.ok) throw new Error('経路ファイルを取得できませんでした。');
      return parseFlightPathFiles(await response.json());
    },
  });
  const files = query.data?.files;
  const paths = useMemo(() => files?.flatMap((file) => file.paths) ?? [], [files]);
  return { query, paths };
}
