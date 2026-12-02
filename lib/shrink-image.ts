/**
 * 올릴 사진을 브라우저에서 줄인다 (긴 쪽 1080px, JPEG, 300KB 이하).
 * 휴대폰 사진은 3~10MB라 그대로 보내면 느리고 저장소도 금방 찬다. 줄이면서 위치 정보(EXIF)도 같이 빠진다
 */
const MAX_SIDE = 1080;
const MAX_BYTES = 300 * 1024;
/** [화질, 크기 배율] 순서로 시도해서 처음으로 MAX_BYTES 안에 들어오는 것을 쓴다 */
const STEPS: [number, number][] = [
  [0.82, 1],
  [0.7, 1],
  [0.6, 0.8],
  [0.5, 0.65],
];

function toBlob(canvas: HTMLCanvasElement, quality: number) {
  return new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/jpeg", quality));
}

function toDataUrl(blob: Blob) {
  return new Promise<string>((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result));
    reader.onerror = () => reject(reader.error);
    reader.readAsDataURL(blob);
  });
}

export class ShrinkError extends Error {}

/** dataUrl: 미리보기용 / base64: 서버로 보낼 JPEG 내용 */
export async function shrinkImage(file: File): Promise<{ dataUrl: string; base64: string }> {
  if (!file.type.startsWith("image/")) throw new ShrinkError("사진 파일만 올릴 수 있어요");
  if (file.size > 25 * 1024 * 1024) throw new ShrinkError("사진이 너무 커요 (25MB 이하)");
  let bitmap: ImageBitmap;
  try {
    bitmap = await createImageBitmap(file);
  } catch {
    throw new ShrinkError("이 사진은 읽지 못했어요. JPG·PNG 사진으로 골라 주세요");
  }
  const base = Math.min(1, MAX_SIDE / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  let blob: Blob | null = null;
  for (const [quality, scale] of STEPS) {
    canvas.width = Math.max(1, Math.round(bitmap.width * base * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * base * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) break;
    // 투명한 PNG는 JPEG로 바꾸면 검게 나와서 흰 바탕을 깐다
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    blob = await toBlob(canvas, quality);
    if (blob && blob.size <= MAX_BYTES) break;
  }
  bitmap.close();
  if (!blob || blob.size > MAX_BYTES) throw new ShrinkError("사진을 줄이지 못했어요. 다른 사진을 골라 주세요");
  const dataUrl = await toDataUrl(blob);
  return { dataUrl, base64: dataUrl.slice(dataUrl.indexOf(",") + 1) };
}
