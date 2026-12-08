import { poseFromLandmarks, type PoseSample } from "@/lib/face-pose";

/**
 * MediaPipe FaceLandmarker — tumatakbo lahat sa browser. Walang frame na
 * umaalis para sa detection.
 *
 * Dinamikong ini-import at nakaload lang kapag kailangan, para hindi bumigat
 * ang unang bukas ng /scan. Kung mabigo (lumang device, mahinang data, walang
 * WebGL) ay nagbabalik ng null — babalik ang scan sa timer mode.
 */

const WASM_PATH = "/mediapipe/wasm";
const MODEL_PATH = "/models/face_landmarker.task";
const LOAD_TIMEOUT_MS = 25_000;

export interface PoseDetector {
  detect(video: HTMLVideoElement, timestampMs: number): PoseSample | null;
  close(): void;
}

let pending: Promise<PoseDetector | null> | null = null;

export function loadPoseDetector(): Promise<PoseDetector | null> {
  if (!pending) {
    pending = createDetector().catch((error) => {
      console.warn("Face detection unavailable, falling back to timer mode:", error);
      pending = null;
      return null;
    });
  }
  return pending;
}

async function createDetector(): Promise<PoseDetector | null> {
  const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");

  const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);

  const build = (delegate: "GPU" | "CPU") =>
    FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_PATH, delegate },
      runningMode: "VIDEO",
      numFaces: 1,
    });

  // Hindi lahat ng device may WebGL — subukan ang CPU bago sumuko.
  const landmarker = await build("GPU").catch(() => build("CPU"));

  let lastTimestamp = 0;

  return {
    detect(video, timestampMs) {
      if (!video.videoWidth || !video.videoHeight) return null;

      // detectForVideo ay nangangailangan ng pataas na timestamp.
      const timestamp = timestampMs > lastTimestamp ? timestampMs : lastTimestamp + 1;
      lastTimestamp = timestamp;

      try {
        const result = landmarker.detectForVideo(video, timestamp);
        const landmarks = result.faceLandmarks?.[0];
        if (!landmarks?.length) return null;
        return poseFromLandmarks(landmarks, video.videoHeight / video.videoWidth);
      } catch {
        return null;
      }
    },
    close() {
      landmarker.close();
    },
  };
}

export function withTimeout<T>(promise: Promise<T>, ms = LOAD_TIMEOUT_MS): Promise<T | null> {
  return Promise.race([
    promise,
    new Promise<null>((resolve) => setTimeout(() => resolve(null), ms)),
  ]);
}
