import type { Img } from "./layout";

/** Draws an SVG (a map from the platform's own boundaries) as a PNG at `width` pixels, for slides and PowerPoint. */
export async function svgToPng(svg: string, width: number): Promise<Img> {
  const m = /viewBox="[\d.\s-]*?\s([\d.]+)\s([\d.]+)"/.exec(svg);
  const vw = m ? Number(m[1]) : 1200, vh = m ? Number(m[2]) : 900;
  const height = Math.round((width * vh) / vw);
  const sized = svg.replace(/<svg ([^>]*?)width="[\d.]+" height="[\d.]+"/, `<svg $1width="${width}" height="${height}"`);
  const url = URL.createObjectURL(new Blob([sized], { type: "image/svg+xml;charset=utf-8" }));
  try {
    const img = await load(url);
    const canvas = document.createElement("canvas");
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext("2d")!;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, width, height);
    ctx.drawImage(img, 0, 0, width, height);
    return { src: canvas.toDataURL("image/png"), w: width, h: height };
  } finally {
    URL.revokeObjectURL(url);
  }
}

/** A logo as a PNG (PowerPoint shows PNG everywhere; an SVG logo is drawn at a good size first), with its size. */
export async function logoImage(dataUrl: string): Promise<Img> {
  const img = await load(dataUrl);
  const w0 = img.naturalWidth || 600, h0 = img.naturalHeight || 200;
  if (!dataUrl.startsWith("data:image/svg") && w0 <= 1600) return { src: dataUrl, w: w0, h: h0 };
  const scale = Math.min(4, 1200 / w0);
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(w0 * scale);
  canvas.height = Math.round(h0 * scale);
  canvas.getContext("2d")!.drawImage(img, 0, 0, canvas.width, canvas.height);
  return { src: canvas.toDataURL("image/png"), w: canvas.width, h: canvas.height };
}

function load(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error("The image could not be read."));
    img.src = src;
  });
}

/** Reads a chosen file as a data address. */
export function readFile(file: File): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    r.onload = () => resolve(String(r.result));
    r.onerror = () => reject(new Error("The file could not be read."));
    r.readAsDataURL(file);
  });
}
