// 품목명 자동완성 목록 (앱 주문 + 예전 주문 목록, 품목마다 가장 최근 한 줄). 로그인 뒤 미리 받아 둔다.
import { api } from '../api/client';
import { unpack } from '../../../server/src/domain/pack';

export const pastCatalogQuery = <T,>() => ({
  queryKey: ['pastCatalog'],
  queryFn: async () => unpack<T>((await api<{ items: any }>('pastCatalog')).items),
  staleTime: 10 * 60_000,
  retry: false,
});
