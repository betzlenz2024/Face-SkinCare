"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  RotateCcw,
  ShieldCheck,
} from "lucide-react";
import { SCAN_STEPS } from "@/lib/scan-config";
import { Button } from "@/components/ui/button";

type Phase = "idle" | "preview" | "scanning" | "uploading" | "error";

interface CapturedImage {
  angle: string;
  dataUrl: string;
}

export default function ScanPage() {
  const router = useRouter();
  const videoRef = useRef<HTMLVideoElement>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const cancelRef = useRef(false);
  const mountedRef = useRef(true);
  const imagesRef = useRef<CapturedImage[]>([]);

  const [phase, setPhase] = useState<Phase>("idle");
  const [stepIndex, setStepIndex] = useState(0);
  const [stepProgress, setStepProgress] = useState(0);
  const [captured, setCaptured] = useState(0);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      cancelRef.current = true;
      streamRef.current?.getTracks().forEach((t) => t.stop());
    };
  }, []);

  const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));

  async function startCamera() {
    setError(null);
    if (!navigator.mediaDevices?.getUserMedia) {
      setError(
        "Camera is not available. Use a modern browser over a secure (HTTPS) connection.",
      );
      setPhase("error");
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: "user",
          width: { ideal: 720 },
          height: { ideal: 720 },
        },
        audio: false,
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setPhase("preview");
    } catch {
      setError(
        "We couldn't access your camera. Please allow camera permission in your browser and try again.",
      );
      setPhase("error");
    }
  }

  function captureFrame(): string | null {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return null;
    const max = 640;
    const scale = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.72);
  }

  async function analyze() {
    setPhase("uploading");
    setError(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images: imagesRef.current }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json.error || "Analysis failed");
      router.push(`/analysis?id=${json.reportId}`);
    } catch (e) {
      setError((e as Error).message);
      setPhase("error");
    }
  }

  async function runScan() {
    if (!streamRef.current) {
      await startCamera();
    }
    if (!streamRef.current) return;

    cancelRef.current = false;
    imagesRef.current = [];
    setCaptured(0);
    setPhase("scanning");

    for (let i = 0; i < SCAN_STEPS.length; i++) {
      if (cancelRef.current) break;
      setStepIndex(i);
      setStepProgress(0);
      const step = SCAN_STEPS[i];
      const start = performance.now();
      while (performance.now() - start < step.durationMs) {
        if (cancelRef.current || !mountedRef.current) break;
        setStepProgress(Math.min(1, (performance.now() - start) / step.durationMs));
        await sleep(100);
      }
      if (cancelRef.current) break;

      const dataUrl = captureFrame();
      if (dataUrl) {
        imagesRef.current.push({ angle: step.id, dataUrl });
        setCaptured(imagesRef.current.length);
      }
      await sleep(250);
    }

    if (cancelRef.current) {
      setPhase("preview");
      return;
    }

    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    await analyze();
  }

  function reset() {
    cancelRef.current = true;
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
    imagesRef.current = [];
    setCaptured(0);
    setStepIndex(0);
    setStepProgress(0);
    setError(null);
    setPhase("idle");
  }

  const step = SCAN_STEPS[stepIndex];
  const remaining = step
    ? Math.max(0, Math.ceil((step.durationMs * (1 - stepProgress)) / 1000))
    : 0;

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div>
        <h1 className="font-display text-3xl font-semibold">Scan my face</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          A guided 30-second, five-angle scan. Hold still, use good lighting, and
          avoid filters.
        </p>
      </div>

      <div className="card-surface overflow-hidden p-0">
        <div className="relative aspect-square w-full overflow-hidden bg-[#0f231d] sm:aspect-video">
          <video
            ref={videoRef}
            playsInline
            muted
            className="h-full w-full scale-x-[-1] object-cover"
          />

          {/* Face guide */}
          {(phase === "preview" || phase === "scanning") && (
            <div className="pointer-events-none absolute inset-0 grid place-items-center">
              <div className="h-[72%] w-[52%] rounded-[50%] border-2 border-dashed border-white/70" />
            </div>
          )}

          {/* Idle overlay */}
          {phase === "idle" && (
            <div className="absolute inset-0 grid place-items-center bg-[#0f231d]/90 p-6 text-center">
              <div className="text-primary-foreground">
                <Camera className="mx-auto h-10 w-10 opacity-80" />
                <p className="mt-3 font-display text-xl font-semibold">
                  Camera is off
                </p>
                <p className="mx-auto mt-1 max-w-xs text-sm text-primary-foreground/70">
                  Enable your camera to begin the guided scan.
                </p>
                <Button onClick={startCamera} className="mt-5" size="lg">
                  <Camera className="h-4 w-4" /> Enable camera
                </Button>
              </div>
            </div>
          )}

          {/* Scanning overlay */}
          {phase === "scanning" && step && (
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-5 text-white">
              <div className="flex items-center justify-between text-sm">
                <span className="rounded-full bg-white/15 px-3 py-1">
                  Step {stepIndex + 1} of {SCAN_STEPS.length} · {step.label}
                </span>
                <span className="font-display text-2xl font-semibold tabular-nums">
                  {remaining}s
                </span>
              </div>
              <p className="mt-2 text-sm text-white/90">{step.instruction}</p>
              <div className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-white/20">
                <div
                  className="h-full rounded-full bg-highlight transition-[width] duration-100"
                  style={{ width: `${stepProgress * 100}%` }}
                />
              </div>
              <div className="mt-3 flex gap-1.5">
                {SCAN_STEPS.map((s, i) => (
                  <span
                    key={s.id}
                    className={`h-1.5 flex-1 rounded-full ${
                      i < stepIndex
                        ? "bg-highlight"
                        : i === stepIndex
                          ? "bg-white"
                          : "bg-white/25"
                    }`}
                  />
                ))}
              </div>
            </div>
          )}

          {/* Uploading overlay */}
          {phase === "uploading" && (
            <div className="absolute inset-0 grid place-items-center bg-[#0f231d]/90 p-6 text-center text-primary-foreground">
              <div>
                <Loader2 className="mx-auto h-10 w-10 animate-spin text-highlight" />
                <p className="mt-4 font-display text-xl font-semibold">
                  Analyzing your skin…
                </p>
                <p className="mx-auto mt-1 max-w-xs text-sm text-primary-foreground/70">
                  Our AI is reviewing your {captured} captured angles. This usually
                  takes 10–30 seconds.
                </p>
              </div>
            </div>
          )}

          {/* Error overlay */}
          {phase === "error" && (
            <div className="absolute inset-0 grid place-items-center bg-[#0f231d]/90 p-6 text-center text-primary-foreground">
              <div>
                <AlertCircle className="mx-auto h-10 w-10 text-accent" />
                <p className="mt-3 font-display text-xl font-semibold">
                  Something went wrong
                </p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-primary-foreground/70">
                  {error}
                </p>
                <Button onClick={reset} className="mt-5" size="lg">
                  <RotateCcw className="h-4 w-4" /> Try again
                </Button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            {phase === "scanning" ? (
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-primary" />
                Captured {captured} of {SCAN_STEPS.length}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-primary" />
                Your images are processed securely and not sold.
              </span>
            )}
          </div>

          <div className="flex gap-2">
            {phase === "preview" && (
              <Button onClick={runScan} size="lg">
                Begin guided scan
              </Button>
            )}
            {phase === "scanning" && (
              <Button onClick={reset} variant="outline">
                Cancel
              </Button>
            )}
            {phase === "error" && (
              <Button onClick={reset} variant="outline">
                Restart
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="card-surface p-5">
        <h2 className="font-display text-lg font-semibold">Tips for a good scan</h2>
        <ul className="mt-3 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
          <li>• Use soft, even lighting — face a window if possible.</li>
          <li>• Remove glasses and avoid heavy filters or makeup filters.</li>
          <li>• Keep a neutral expression and hold your phone steady.</li>
          <li>• Follow each on-screen prompt and turn slowly.</li>
        </ul>
      </div>
    </div>
  );
}
