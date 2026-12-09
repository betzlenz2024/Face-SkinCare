import { poseFromLandmarks, type PoseSample } from "@/lib/face-pose";

/**
 * MediaPipe FaceLandmarker — tumatakbo lahat sa browser. Walang frame na
 * umaalis para sa detection.
 *
 * Dinamikong ini-import at nakaload lang kapag kailangan. Kung mabigo, nagbabalik
 * ng null at nakatala ang dahilan sa `getFaceCheckFailure()` — babalik ang scan
 * sa timer mode, pero alam natin kung bakit.
 */

const WASM_PATH = "/mediapipe/wasm";
const MODEL_PATH = "/models/face_landmarker.task";

/**
 * Sariling palugit kada delegate. May mga device na hindi kailanman sumasagot
 * sa GPU request — hindi nagre-reject, naghihintay lang. Kung iisa lang ang
 * palugit para sa lahat, nauubos ito ng GPU at hindi na naaabot ang CPU.
 */
const DELEGATE_TIMEOUT_MS = 9_000;

export interface PoseDetector {
  detect(video: HTMLVideoElement, timestampMs: number): PoseSample | null;
  close(): void;
}

export type FaceCheckFailure = "timeout" | "delegates-failed" | "load-error";

let pending: Promise<PoseDetector | null> | null = null;
let failure: FaceCheckFailure | null = null;

export function getFaceCheckFailure(): FaceCheckFailure | null {
  return failure;
}

/** Simulan nang maaga — habang nag-aayos pa ang user, naglo-load na ito. */
export function preloadPoseDetector(): void {
  void loadPoseDetector();
}

export function loadPoseDetector(): Promise<PoseDetector | null> {
  if (!pending) {
    pending = createDetector()
      .then((detector) => {
        failure = null;
        return detector;
      })
      .catch((error) => {
        console.warn("Face check unavailable, falling back to timer mode:", error);
        failure ??= "load-error";
        pending = null;
        return null;
      });
  }
  return pending;
}

async function createDetector(): Promise<PoseDetector> {
  const { FaceLandmarker, FilesetResolver } = await import("@mediapipe/tasks-vision");

  const fileset = await FilesetResolver.forVisionTasks(WASM_PATH);

  const build = (delegate: "GPU" | "CPU") =>
    FaceLandmarker.createFromOptions(fileset, {
      baseOptions: { modelAssetPath: MODEL_PATH, delegate },
      runningMode: "VIDEO",
      numFaces: 1,
    });

  const buildWithTimeout = async (delegate: "GPU" | "CPU") => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    const guard = new Promise<never>((_, reject) => {
      timer = setTimeout(
        () => reject(new Error(`${delegate} delegate did not respond`)),
        DELEGATE_TIMEOUT_MS,
      );
    });
    try {
      return await Promise.race([build(delegate), guard]);
    } finally {
      if (timer) clearTimeout(timer);
    }
  };

  const landmarker = await buildWithTimeout("GPU")
    .catch((gpuError) => {
      console.warn("GPU delegate unavailable, trying CPU:", gpuError);
      return buildWithTimeout("CPU");
    })
    .catch((cpuError) => {
      failure = "delegates-failed";
      throw cpuError;
    });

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

export function withTimeout<T>(promise: Promise<T>, ms: number): Promise<T | null> {
  return new Promise((resolve) => {
    const timer = setTimeout(() => resolve(null), ms);
    promise.then(
      (value) => {
        clearTimeout(timer);
        resolve(value);
      },
      () => {
        clearTimeout(timer);
        resolve(null);
      },
    );
  });
}
