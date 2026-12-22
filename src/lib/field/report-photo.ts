import { createCanvas, loadImage } from "@napi-rs/canvas";

const MAX_EDGE = 1400;
const JPEG_QUALITY = 0.82;

export function isJpeg(buffer: Buffer): boolean {
  return buffer.length >= 3 && buffer[0] === 0xff && buffer[1] === 0xd8 && buffer[2] === 0xff;
}

export function isPng(buffer: Buffer): boolean {
  return buffer.length >= 8 && buffer[0] === 0x89 && buffer[1] === 0x50 && buffer[2] === 0x4e && buffer[3] === 0x47;
}

export function isWebp(buffer: Buffer): boolean {
  return (
    buffer.length >= 12 &&
    buffer.subarray(0, 4).toString("ascii") === "RIFF" &&
    buffer.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

export function pdfKitCanEmbed(buffer: Buffer): boolean {
  return isJpeg(buffer) || isPng(buffer);
}

export async function prepareReportPhoto(buffer: Buffer): Promise<Buffer | null> {
  if (!buffer || buffer.length < 24) return null;

  try {
    const image = await loadImage(buffer);
    const scale = Math.min(1, MAX_EDGE / Math.max(image.width, image.height));
    const width = Math.max(1, Math.round(image.width * scale));
    const height = Math.max(1, Math.round(image.height * scale));
    const canvas = createCanvas(width, height);
    const ctx = canvas.getContext("2d");
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(image, 0, 0, width, height);
    return canvas.toBuffer("image/jpeg", JPEG_QUALITY);
  } catch {
    return pdfKitCanEmbed(buffer) ? buffer : null;
  }
}
