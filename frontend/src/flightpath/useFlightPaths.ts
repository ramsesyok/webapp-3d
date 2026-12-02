import { useQuery } from '@tanstack/react-query';
import { useMemo } from 'react';
import { parseFlightPathFiles } from './flightPathService';

/**
 * バックエンドの経路ファイルを取得し、パネル用のファイル別の結果と描画用の座標配列を返す。
 * FlightPathPanel は query を、2Dと3Dのレイヤーは同じ paths を使う。
 */
export function useFlightPaths() {
  const query = useQuery({
    queryKey: ['route-files'],
    queryFn: async ({ signal }) => {
      // ファイルの追加・更新をパネルの再読み込みで確認できるよう、HTTPキャッシュを再検証する。
      const response = await fetch('/map/paths.json', { signal, cache: 'no-cache' });
      if (!response.ok) throw new Error('経路ファイルを取得できませんでした。');
      return parseFlightPathFiles(await response.json());
    },
  });
  const files = query.data?.files;
  // 取得状態や画面の表示だけが変わったときに、描画側へ渡す配列の参照を保つ。
  const paths = useMemo(() => files?.flatMap((file) => file.paths) ?? [], [files]);
  return { query, paths };
}
