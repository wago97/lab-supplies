// 많은 줄을 보낼 때 열 이름을 한 번만 쓰는 형태: { c: 열 이름들, r: 줄마다 값 배열 } (응답 크기를 크게 줄인다)
export interface Packed { c: string[]; r: unknown[][] }

export function pack<T extends object>(rows: T[]): Packed {
  const c = rows.length ? Object.keys(rows[0]) : [];
  return { c, r: rows.map((x) => c.map((k) => (x as any)[k])) };
}

export function unpack<T>(p: Packed | T[] | undefined): T[] {
  if (!p) return [];
  if (Array.isArray(p)) return p;
  return p.r.map((v) => Object.fromEntries(p.c.map((k, i) => [k, v[i]])) as T);
}
