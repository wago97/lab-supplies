// 사진 줄이기 (글자 인식용)
/** 사진을 줄여 JPEG base64로 (긴 변 2000px) — 글자 인식에 충분하고 올리기 가볍게 */
export async function shrinkImage(file: File): Promise<{ b64: string; mime: string }> {
  const url = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, bad) => { const i = new Image(); i.onload = () => ok(i); i.onerror = () => bad(new Error('사진을 열지 못했습니다. JPG · PNG로 다시 찍어 주세요.')); i.src = url; });
    const k = Math.min(1, 2000 / Math.max(img.width, img.height));
    const c = document.createElement('canvas'); c.width = Math.round(img.width * k); c.height = Math.round(img.height * k);
    c.getContext('2d')!.drawImage(img, 0, 0, c.width, c.height);
    return { b64: c.toDataURL('image/jpeg', 0.85).split(',')[1], mime: 'image/jpeg' };
  } finally { URL.revokeObjectURL(url); }
}

