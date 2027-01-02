export const ACCEPTED_PHOTO_TYPES = ["image/jpeg", "image/png", "image/heic"];
export const MAX_PHOTO_SIZE_MB = 8;
// 一度読み込んだ写真を端末に残して使い回す。古い写真が残らないよう、保存するたびに別のファイル名を使うこと
export const PHOTO_CACHE_CONTROL = "private, max-age=31536000, immutable";

function normalizeFileType(file: File): string {
  if (file.type) {
    return file.type;
  }
  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".heic")) {
    return "image/heic";
  }
  if (lowerName.endsWith(".png")) {
    return "image/png";
  }
  return "image/jpeg";
}

// 登録できない写真なら、その理由を返す
export function validatePhotoFile(file: File): string | null {
  if (!ACCEPTED_PHOTO_TYPES.includes(normalizeFileType(file))) {
    return "JPEG / PNG / HEIC の画像を選択してください";
  }
  if (file.size > MAX_PHOTO_SIZE_MB * 1024 * 1024) {
    return `${MAX_PHOTO_SIZE_MB}MB 以下の画像を選択してください`;
  }
  return null;
}

export const MAX_PHOTOS_PER_UPLOAD = 10;

// まとめて追加できない写真が含まれていれば、その理由を返す
export function validatePhotoFiles(files: File[]): string | null {
  if (files.length > MAX_PHOTOS_PER_UPLOAD) {
    return `写真を一度に追加できるのは${MAX_PHOTOS_PER_UPLOAD}枚までです`;
  }
  return files.map(validatePhotoFile).find((message) => message !== null) ?? null;
}
