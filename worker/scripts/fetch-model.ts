// Downloads a YOLOv8n person-detection model in ONNX format.
// Override the source with MODEL_URL; destination with MODEL_PATH.
import { mkdir } from "node:fs/promises";
import { dirname } from "node:path";

// Standard COCO YOLOv8n export (output [1, 84, 8400]). Override with MODEL_URL.
const MODEL_URL =
  process.env.MODEL_URL ??
  "https://github.com/Hyuto/yolov8-onnxruntime-web/raw/master/public/model/yolov8n.onnx";
const MODEL_PATH = process.env.MODEL_PATH ?? "./models/yolov8n.onnx";

if (await Bun.file(MODEL_PATH).exists()) {
  console.log(`✅ Model already present at ${MODEL_PATH}`);
  process.exit(0);
}

console.log(`Downloading ${MODEL_URL} ...`);
const res = await fetch(MODEL_URL);
if (!res.ok) {
  console.error(`❌ Download failed: HTTP ${res.status}`);
  process.exit(1);
}

await mkdir(dirname(MODEL_PATH), { recursive: true });
await Bun.write(MODEL_PATH, res);
const size = (await Bun.file(MODEL_PATH).size) / 1e6;
console.log(`✅ Saved ${MODEL_PATH} (${size.toFixed(1)} MB)`);
