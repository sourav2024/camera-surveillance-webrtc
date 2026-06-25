import { CameraPipeline } from "./pipeline.ts";
import type { Detector } from "./detector.ts";
import type { WorkerCamera } from "./types.ts";

// Owns the set of running pipelines and reconciles them with desired state.
// Each pipeline runs independently; one failing or stopping never affects others.
export class PipelineManager {
  private pipelines = new Map<string, CameraPipeline>();

  constructor(private detector: Detector) {}

  async reconcile(cameras: WorkerCamera[]): Promise<void> {
    const desired = new Map(
      cameras.filter((c) => c.desiredRunning && c.enabled).map((c) => [c.id, c]),
    );

    // Start pipelines that should be running but aren't.
    for (const [id, cam] of desired) {
      if (!this.pipelines.has(id)) {
        const pipeline = new CameraPipeline(cam, this.detector);
        this.pipelines.set(id, pipeline);
        pipeline.start().catch((e) => {
          console.error(`[manager] failed to start ${id}:`, e.message);
          this.pipelines.delete(id);
        });
      }
    }

    // Stop pipelines that are running but no longer desired (or were deleted).
    for (const [id, pipeline] of this.pipelines) {
      if (!desired.has(id)) {
        await pipeline.stop();
        this.pipelines.delete(id);
      }
    }
  }

  async stopAll(): Promise<void> {
    for (const pipeline of this.pipelines.values()) await pipeline.stop();
    this.pipelines.clear();
  }
}
