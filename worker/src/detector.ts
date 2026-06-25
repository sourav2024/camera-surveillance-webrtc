import * as ort from "onnxruntime-node";
import type { Detection } from "./types.ts";

const INPUT_SIZE = 640; // YOLOv8 default input resolution.
const PERSON_CLASS = 0; // COCO 'person'.
const IOU_THRESHOLD = 0.45;

// Wraps a YOLOv8 ONNX model and detects people in RGB frames.
export class Detector {
  private session: ort.InferenceSession | null = null;
  private inputName = "images";

  get ready(): boolean {
    return this.session !== null;
  }

  async init(modelPath: string): Promise<void> {
    this.session = await ort.InferenceSession.create(modelPath);
    this.inputName = this.session.inputNames[0] ?? "images";
    console.log(`[detector] loaded ${modelPath} (input: ${this.inputName})`);
  }

  // `rgb` is a tightly-packed RGB frame already scaled to 640x640 (HWC, uint8).
  // origW/origH are the source frame dimensions used to scale boxes back.
  async detect(
    rgb: Uint8Array,
    origW: number,
    origH: number,
    confThreshold: number,
  ): Promise<Detection[]> {
    if (!this.session) return [];

    // HWC uint8 [0,255] -> CHW float32 [0,1].
    const area = INPUT_SIZE * INPUT_SIZE;
    const input = new Float32Array(3 * area);
    for (let i = 0; i < area; i++) {
      input[i] = rgb[i * 3] / 255; // R
      input[area + i] = rgb[i * 3 + 1] / 255; // G
      input[2 * area + i] = rgb[i * 3 + 2] / 255; // B
    }

    const tensor = new ort.Tensor("float32", input, [1, 3, INPUT_SIZE, INPUT_SIZE]);
    const out = await this.session.run({ [this.inputName]: tensor });
    const result = out[this.session.outputNames[0]];
    return this.postprocess(
      result.data as Float32Array,
      result.dims as number[],
      origW,
      origH,
      confThreshold,
    );
  }

  // Decodes YOLOv8 output [1, 4+numClasses, numAnchors], keeps 'person', runs NMS.
  private postprocess(
    data: Float32Array,
    dims: number[],
    origW: number,
    origH: number,
    confThreshold: number,
  ): Detection[] {
    const channels = dims[1]; // 4 + numClasses (84 for COCO)
    const anchors = dims[2]; // 8400
    const sx = origW / INPUT_SIZE;
    const sy = origH / INPUT_SIZE;

    const candidates: Detection[] = [];
    for (let i = 0; i < anchors; i++) {
      const score = data[(4 + PERSON_CLASS) * anchors + i];
      if (score < confThreshold) continue;

      const cx = data[0 * anchors + i];
      const cy = data[1 * anchors + i];
      const w = data[2 * anchors + i];
      const h = data[3 * anchors + i];

      const x = (cx - w / 2) * sx;
      const y = (cy - h / 2) * sy;
      candidates.push({
        confidence: score,
        bbox: [
          Math.max(0, Math.round(x)),
          Math.max(0, Math.round(y)),
          Math.round(w * sx),
          Math.round(h * sy),
        ],
      });
      void channels;
    }
    return nms(candidates, IOU_THRESHOLD);
  }
}

function iou(a: Detection["bbox"], b: Detection["bbox"]): number {
  const [ax, ay, aw, ah] = a;
  const [bx, by, bw, bh] = b;
  const x1 = Math.max(ax, bx);
  const y1 = Math.max(ay, by);
  const x2 = Math.min(ax + aw, bx + bw);
  const y2 = Math.min(ay + ah, by + bh);
  const inter = Math.max(0, x2 - x1) * Math.max(0, y2 - y1);
  const union = aw * ah + bw * bh - inter;
  return union <= 0 ? 0 : inter / union;
}

// Greedy non-maximum suppression, highest confidence first.
function nms(dets: Detection[], threshold: number): Detection[] {
  const sorted = [...dets].sort((a, b) => b.confidence - a.confidence);
  const keep: Detection[] = [];
  for (const d of sorted) {
    if (keep.every((k) => iou(k.bbox, d.bbox) < threshold)) keep.push(d);
  }
  return keep;
}
