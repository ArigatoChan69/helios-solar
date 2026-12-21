import { createWorker } from "tesseract.js";
import workerPath from "tesseract.js/dist/worker.min.js?url";
import corePath from "tesseract.js-core/tesseract-core-lstm.wasm.js?url";
import { imageDimensions, usageCandidates } from "./bill";

// Run only against packaged assets. No text or pixels are stored in the project.
export async function readBill(file: File, signal: AbortSignal) {
  if (!file.size || file.size > 5000000) throw Error("Image size");
  const [w, h] = imageDimensions(
    new Uint8Array(await file.arrayBuffer()),
    file.type,
  );
  if (!w || !h || w * h > 16000000 || w > 10000 || h > 10000)
    throw Error("Dimensions");
  const bitmap = await createImageBitmap(file);
  const ratio = Math.min(1, 2400 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement("canvas");
  canvas.width = Math.round(bitmap.width * ratio);
  canvas.height = Math.round(bitmap.height * ratio);
  const ctx = canvas.getContext("2d", { alpha: false });
  if (!ctx) {
    bitmap.close();
    throw Error("Canvas");
  }
  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close();
  signal.throwIfAborted();
  const langPath = import.meta.env.BASE_URL + "ocr";
  const worker = await createWorker("eng", 1, {
    workerPath,
    corePath,
    langPath,
    workerBlobURL: false,
    cacheMethod: "none",
    errorHandler: () => {},
  });
  const stop = () => {
    void worker.terminate();
  };
  signal.addEventListener("abort", stop, { once: true });
  try {
    signal.throwIfAborted();
    const result = await worker.recognize(canvas);
    return usageCandidates(result.data.text);
  } finally {
    signal.removeEventListener("abort", stop);
    stop();
    canvas.width = 0;
  }
}
