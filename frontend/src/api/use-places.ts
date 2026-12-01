import { useQueryClient } from '@tanstack/react-query';
import type { PlaceInput, SearchFilters } from '../places';
import {
  getPlace,
  getGetPlaceQueryKey,
  getListPlacesQueryKey,
  useCreatePlace,
  useDeletePlace,
  useGetPlace,
  useListPlaces,
  useUpdatePlace,
} from './generated/places';

// Orvalが生成したフックを呼ぶ。HTTPレスポンスから画面で使う本文を取り出す。
export function usePlaces(filters: SearchFilters, enabled = true) {
  return useListPlaces(filters, { query: { enabled, select: (response) => response.data } });
}

export function usePlace(id: number | undefined) {
  return useGetPlace(id ?? 0, {
    query: {
      enabled: id !== undefined,
      select: (response) => response.data,
      // 選択を外した場所の詳細は、すぐにキャッシュから消す（gcTimeの既定値は5分）。
      // 削除した場所のURLへブラウザーの「戻る」で移ったとき、古い詳細を表示せずに取得し直し、見つからないことを表示するため。
      gcTime: 0,
    },
  });
}

export function usePlaceMutations() {
  const client = useQueryClient();
  const create = useCreatePlace();
  const update = useUpdatePlace();
  const remove = useDeletePlace();

  // パラメーターなしのキーで、検索条件ごとの一覧キャッシュをすべて再取得対象にする。
  const invalidateLists = () => client.invalidateQueries({ queryKey: getListPlacesQueryKey() });

  return {
    async get(id: number) {
      return (await getPlace(id)).data;
    },
    async create(body: PlaceInput) {
      const response = await create.mutateAsync({ data: body });
      await invalidateLists();
      return response.data;
    },
    async createMany(inputs: PlaceInput[]) {
      let latest;
      try {
        for (const data of inputs) latest = (await create.mutateAsync({ data })).data;
        return latest;
      } finally {
        await invalidateLists();
      }
    },
    async update(id: number, body: PlaceInput) {
      const response = await update.mutateAsync({ placeId: id, data: body });
      await Promise.all([
        invalidateLists(),
        client.invalidateQueries({ queryKey: getGetPlaceQueryKey(id), exact: true }),
      ]);
      return response.data;
    },
    async remove(id: number) {
      await remove.mutateAsync({ placeId: id });
      // 削除した場所の詳細キャッシュは、ここでは消さない。まだ選択中なので、消すとTanStack Queryが詳細を再取得して404になる。
      // 呼び出し側が選択を外すと、usePlaceのgcTime: 0によってキャッシュから消える。
      await invalidateLists();
    },
  };
}
