'use client';

type ResizedImageResult = {
  blob: Blob;
  width: number;
  height: number;
};

async function loadHeicAsJpeg(file: File): Promise<Blob> {
  const heic2anyModule = await import("heic2any");
  const heic2any = heic2anyModule.default ?? heic2anyModule;
  const result = await heic2any({
    blob: file,
    toType: "image/jpeg",
  });

  if (result instanceof Blob) {
    return result;
  }
  if (Array.isArray(result) && result[0] instanceof Blob) {
    return result[0];
  }
  if ("blob" in result && result.blob instanceof Blob) {
    return result.blob;
  }

  throw new Error("HEIC 画像の変換に失敗しました");
}

async function ensureJpegBlob(file: File): Promise<Blob> {
  const lowerName = file.name.toLowerCase();
  const isHeic = file.type === "image/heic" || lowerName.endsWith(".heic");
  if (isHeic) {
    return loadHeicAsJpeg(file);
  }
  if (file.type === "image/png" || file.type === "image/jpeg" || file.type === "image/jpg") {
    return file;
  }
  if (file.type.startsWith("image/")) {
    // それ以外の画像形式も JPEG に変換
    return file;
  }
  throw new Error("対応していない画像形式です");
}

async function loadImageSource(blob: Blob): Promise<{
  source: CanvasImageSource;
  width: number;
  height: number;
  cleanup: () => void;
}> {
  const objectUrl = URL.createObjectURL(blob);

  if ("createImageBitmap" in window) {
    try {
      const bitmap = await createImageBitmap(blob);
      URL.revokeObjectURL(objectUrl);
      return {
        source: bitmap,
        width: bitmap.width,
        height: bitmap.height,
        cleanup: () => {
          bitmap.close();
        },
      };
    } catch {
      // フォールバックで Image を利用
    }
  }

  const image = await new Promise<HTMLImageElement>((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("画像の読み込みに失敗しました"));
    img.src = objectUrl;
  });

  return {
    source: image,
    width: image.naturalWidth || image.width,
    height: image.naturalHeight || image.height,
    cleanup: () => {
      URL.revokeObjectURL(objectUrl);
      image.src = "";
    },
  };
}

type Rect = { x: number; y: number; width: number; height: number };

// 画像の area の部分を、指定した大きさの JPEG にする
async function renderJpeg(
  source: CanvasImageSource,
  area: Rect,
  width: number,
  height: number,
  quality: number,
): Promise<ResizedImageResult> {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) {
    throw new Error("画像の変換に失敗しました");
  }
  // JPEG は透明にできず、そのままでは透明な部分が黒くなる
  context.fillStyle = "#fff";
  context.fillRect(0, 0, width, height);
  context.imageSmoothingQuality = "high";
  context.drawImage(source, area.x, area.y, area.width, area.height, 0, 0, width, height);

  const blob = await new Promise<Blob>((resolve, reject) => {
    canvas.toBlob(
      (result) => {
        if (result) {
          resolve(result);
        } else {
          reject(new Error("画像の変換に失敗しました"));
        }
      },
      "image/jpeg",
      quality,
    );
  });
  return { blob, width, height };
}

async function resizeImage(blob: Blob, targetWidth: number, quality = 0.85): Promise<ResizedImageResult> {
  const { source, width, height, cleanup } = await loadImageSource(blob);

  try {
    const scale = width > targetWidth ? targetWidth / width : 1;
    return await renderJpeg(
      source,
      { x: 0, y: 0, width, height },
      Math.max(Math.round(width * scale), 1),
      Math.max(Math.round(height * scale), 1),
      quality,
    );
  } finally {
    cleanup();
  }
}

// 表示は最大84px。高精細な画面でもぼやけない大きさにする
const AVATAR_SIZE = 256;

// 丸く切り抜いて表示するのに合わせ、中央を正方形に切り出して縮小する
export async function processAvatar(file: File): Promise<Blob> {
  const { source, width, height, cleanup } = await loadImageSource(await ensureJpegBlob(file));

  try {
    const side = Math.min(width, height);
    const size = Math.min(side, AVATAR_SIZE);
    const area = { x: (width - side) / 2, y: (height - side) / 2, width: side, height: side };
    return (await renderJpeg(source, area, size, size, 0.85)).blob;
  } finally {
    cleanup();
  }
}

export async function processActivityPhoto(
  file: File,
  options?: {
    mainWidth?: number;
    thumbnailWidth?: number;
  },
): Promise<{
  main: ResizedImageResult;
  thumbnail: ResizedImageResult;
}> {
  const mainWidth = options?.mainWidth ?? 1280;
  const thumbnailWidth = options?.thumbnailWidth ?? 320;
  const jpegBlob = await ensureJpegBlob(file);
  const main = await resizeImage(jpegBlob, mainWidth, 0.82);
  const thumbnail = await resizeImage(jpegBlob, thumbnailWidth, 0.75);
  return { main, thumbnail };
}
