// 엑셀 내보내기 (SheetJS). 필요할 때만 불러온다.
export async function downloadXlsx(filename: string, sheets: { name: string; rows: (string | number | null)[][] }[]) {
  const XLSX = await import('xlsx');
  const wb = XLSX.utils.book_new();
  for (const s of sheets) {
    const ws = XLSX.utils.aoa_to_sheet(s.rows);
    ws['!cols'] = (s.rows[0] || []).map((_, i) => ({ wch: Math.min(48, Math.max(8, ...s.rows.map((r) => String(r[i] ?? '').length + 2))) }));
    XLSX.utils.book_append_sheet(wb, ws, s.name.slice(0, 31).replace(/[\\/?*[\]:]/g, ' '));
  }
  XLSX.writeFile(wb, filename);
}

/** 목록 엑셀로 받기 + 받은 사실 기록 (확인 창 없음) */
export async function exportList(kind: string, filename: string, sheets: { name: string; rows: (string | number | null)[][] }[]) {
  await downloadXlsx(filename, sheets);
  const rows = sheets.reduce((n, s) => n + Math.max(0, s.rows.length - 1), 0);
  import('../api/client').then(({ api }) => api('export.log', { kind, file: filename, rows }).catch(() => {}));
  return rows;
}
export const ymd = () => new Date(Date.now() + 9 * 3600_000).toISOString().slice(0, 10).replace(/-/g, '');

/** 엑셀 · CSV 파일의 첫 시트(또는 지정한 이름의 시트)를 탭으로 구분한 글로 바꾼다 */
export async function fileToTsv(file: File, prefer: string[] = []): Promise<string> {
  const XLSX = await import('xlsx');
  const wb = XLSX.read(await file.arrayBuffer(), { type: 'array' });
  const name = prefer.find((n) => wb.SheetNames.includes(n)) || wb.SheetNames[0];
  const rows = XLSX.utils.sheet_to_json<(string | number | null)[]>(wb.Sheets[name], { header: 1, defval: '', raw: false });
  return rows.map((r) => r.map((c) => String(c ?? '').replace(/[\t\r\n]+/g, ' ').trim()).join('\t')).filter((l) => l.replace(/\t/g, '').trim()).join('\n');
}
