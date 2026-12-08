"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  AlertCircle,
  Camera,
  CheckCircle2,
  Loader2,
  RotateCcw,
  ShieldCheck,
  Wallet,
} from "lucide-react";
import { SCAN_STEPS } from "@/lib/scan-config";
import { Button } from "@/components/ui/button";
import { useLanguage } from "@/components/language-provider";
import { localized } from "@/lib/language";
import { poseVerdict, relativePose, type PoseHint, type PoseSample } from "@/lib/face-pose";
import {
  getFaceCheckFailure,
  loadPoseDetector,
  preloadPoseDetector,
  withTimeout,
  type FaceCheckFailure,
  type PoseDetector,
} from "@/lib/face-landmarker";


type Phase = "idle" | "preview" | "scanning" | "uploading" | "error";

interface CapturedImage {
  angle: string;
  dataUrl: string;
}

type CaptureResult = { dataUrl: string; baseline: PoseSample | null };

/** Gaano katagal hintayin ang tamang pose bago laktawan ang anggulo. */
const STEP_TIMEOUT_MS = 15_000;
/** Kailangang steady ang pose nang ganito katagal bago kumuha. */
const HOLD_MS = 600;
const DETECT_INTERVAL_MS = 70;

const HINT_COPY: Record<PoseHint, [string, string]> = {
  ok: ["Hold still…", "Huwag gumalaw…"],
  no_face: ["Move your face into the oval", "Ilagay ang mukha sa loob ng hugis"],
  too_far: ["Move closer to the camera", "Lumapit sa kamera"],
  turn_left: ["Turn a little more to your left", "Lumingon pa nang bahagya pakaliwa"],
  turn_right: ["Turn a little more to your right", "Lumingon pa nang bahagya pakanan"],
  chin_up: ["Raise your chin a little", "Itaas nang bahagya ang baba"],
  chin_down: ["Lower your chin a little", "Ibaba nang bahagya ang baba"],
};

const FAILURE_COPY: Record<FaceCheckFailure, [string, string]> = {
  timeout: ["it did not finish loading in time", "hindi natapos ang pag-load sa oras"],
  "delegates-failed": ["the detector could not start here", "hindi nagsimula ang detector dito"],
  "load-error": ["its files could not be loaded", "hindi na-load ang mga file nito"],
};

const HINT_TONE: Record<PoseHint, string> = {
  ok: "bg-emerald-400/90 text-emerald-950",
  no_face: "bg-red-500/90 text-white",
  too_far: "bg-red-500/90 text-white",
  turn_left: "bg-amber-400/90 text-amber-950",
  turn_right: "bg-amber-400/90 text-amber-950",
  chin_up: "bg-amber-400/90 text-amber-950",
  chin_down: "bg-amber-400/90 text-amber-950",
};

export default function ScanPage() {
  const router = useRouter();
  const { language } = useLanguage();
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
  const [errorCode, setErrorCode] = useState<string | null>(null);
  const [streamNote, setStreamNote] = useState<string | null>(null);
  const [poseHint, setPoseHint] = useState<PoseHint>("ok");
  const [detectionMode, setDetectionMode] = useState<"pose" | "timer" | null>(null);
  const [faceCheckReason, setFaceCheckReason] = useState<FaceCheckFailure | null>(null);
  const [startingCamera, setStartingCamera] = useState(false);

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
        localized(language, "Camera unavailable. Use a modern browser over a secure HTTPS connection.", "Hindi magamit ang kamera. Gumamit ng napapanahong browser sa ligtas na koneksiyong HTTPS."),
      );
      setPhase("error");
      return;
    }
    setStartingCamera(true);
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

      const settings = stream.getVideoTracks()[0]?.getSettings();
      const shortestSide = Math.min(settings?.width ?? 0, settings?.height ?? 0);
      setStreamNote(
        shortestSide && shortestSide < 480
          ? localized(
              language,
              `Your camera is sending a low-resolution picture (${shortestSide}px). Fine details like pores may be missed — try a different device or camera for a sharper scan.`,
              `Mababa ang resolution ng larawang ipinapadala ng kamera mo (${shortestSide}px). Baka hindi makita ang maliliit na detalye gaya ng pores — subukan sa ibang device o kamera para sa mas malinaw na scan.`,
            )
          : null,
      );

      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
      setPhase("preview");
      // Habang nag-aayos pa ang user, naglo-load na ang detector.
      preloadPoseDetector();
    } catch {
      setError(
        localized(language, "We could not access your camera. Allow camera access in your browser and try again.", "Hindi namin ma-access ang kamera mo. Pahintulutan ang paggamit nito sa browser at subukan muli."),
      );
      setPhase("error");
    } finally {
      setStartingCamera(false);
    }
  }

  /**
   * Kinuha mula sa hilaw na video frame — walang filter, walang smoothing, walang
   * pagbabago sa kulay. Ang tanging pagbabago ay laki (downscale) at salamin
   * (para tugma sa preview) — wala itong epekto sa kondisyon ng balat.
   */
  function captureFrame(): string | null {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return null;
    const max = 720;
    const scale = Math.min(1, max / Math.max(video.videoWidth, video.videoHeight));
    const canvas = document.createElement("canvas");
    canvas.width = Math.round(video.videoWidth * scale);
    canvas.height = Math.round(video.videoHeight * scale);
    const ctx = canvas.getContext("2d");
    if (!ctx) return null;

    // Tahasang "none" para hindi ito maipasok nang hindi sinasadya sa hinaharap.
    ctx.filter = "none";
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";

    // Naka-mirror ang preview, kaya naka-mirror din ang kuha — ang nakikita
    // ng gumagamit ang siyang sinusuri.
    ctx.translate(canvas.width, 0);
    ctx.scale(-1, 1);
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    // 0.9 para hindi madurog ng JPEG ang pores at texture.
    return canvas.toDataURL("image/jpeg", 0.9);
  }

  async function analyze() {
    setPhase("uploading");
    setError(null);
    setErrorCode(null);
    try {
      const res = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ images: imagesRef.current, language }),
      });
      const json = await res.json();
      if (!res.ok) {
        setErrorCode(typeof json.code === "string" ? json.code : null);
        throw new Error(json.error || localized(language, "Analysis failed", "Hindi nagtagumpay ang pagsusuri"));
      }
      router.push(`/analysis?id=${json.reportId}`);
    } catch (e) {
      setError((e as Error).message || localized(language, "Something went wrong. Please try again.", "Nagkaroon ng problema. Pakisubukan muli."));
      setPhase("error");
    }
  }

  async function captureWithTimer(step: (typeof SCAN_STEPS)[number]): Promise<CaptureResult | null> {
    const startedAt = performance.now();
    while (!cancelRef.current && mountedRef.current) {
      const elapsed = performance.now() - startedAt;
      if (elapsed >= step.durationMs) break;
      setStepProgress(Math.min(1, elapsed / step.durationMs));
      await sleep(100);
    }
    if (cancelRef.current) return null;
    const dataUrl = captureFrame();
    return dataUrl ? { dataUrl, baseline: null } : null;
  }

  async function captureWithPose(
    step: (typeof SCAN_STEPS)[number],
    detector: PoseDetector,
    baseline: PoseSample | null,
  ): Promise<CaptureResult | null> {
    const video = videoRef.current;
    if (!video) return null;

    const startedAt = performance.now();
    let holdStart: number | null = null;

    while (!cancelRef.current && mountedRef.current) {
      if (performance.now() - startedAt > STEP_TIMEOUT_MS) return null;

      const pose = detector.detect(video, performance.now());
      if (!pose) {
        setPoseHint("no_face");
        holdStart = null;
        setStepProgress(0);
        await sleep(DETECT_INTERVAL_MS);
        continue;
      }

      const verdict = poseVerdict(baseline ? relativePose(pose, baseline) : pose, step.target);
      setPoseHint(verdict.hint);

      if (!verdict.ok) {
        holdStart = null;
        setStepProgress(0);
        await sleep(DETECT_INTERVAL_MS);
        continue;
      }

      if (holdStart === null) holdStart = performance.now();
      const held = performance.now() - holdStart;
      setStepProgress(Math.min(1, held / HOLD_MS));

      if (held >= HOLD_MS) {
        const dataUrl = captureFrame();
        return dataUrl ? { dataUrl, baseline: baseline ? null : pose } : null;
      }

      await sleep(DETECT_INTERVAL_MS);
    }

    return null;
  }

  async function runScan() {
    if (!streamRef.current) {
      await startCamera();
    }
    if (!streamRef.current) return;

    cancelRef.current = false;
    imagesRef.current = [];
    setCaptured(0);
    setPoseHint("ok");
    setPhase("scanning");

    const detector = await withTimeout(loadPoseDetector(), 45_000);
    setDetectionMode(detector ? "pose" : "timer");
    setFaceCheckReason(detector ? null : (getFaceCheckFailure() ?? "timeout"));

    let baseline: PoseSample | null = null;

    for (let i = 0; i < SCAN_STEPS.length; i++) {
      if (cancelRef.current || !mountedRef.current) break;
      const step = SCAN_STEPS[i];
      setStepIndex(i);
      setStepProgress(0);

      const result: CaptureResult | null = detector
        ? await captureWithPose(step, detector, baseline)
        : await captureWithTimer(step);

      if (cancelRef.current || !mountedRef.current) break;

      if (result) {
        if (result.baseline) baseline = result.baseline;
        imagesRef.current.push({ angle: step.id, dataUrl: result.dataUrl });
        setCaptured(imagesRef.current.length);
      }
      await sleep(200);
    }

    if (cancelRef.current || !mountedRef.current) {
      setPhase("preview");
      return;
    }

    if (imagesRef.current.length < 3) {
      streamRef.current?.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
      setError(
        localized(
          language,
          "We could not capture enough angles. Move to a brighter spot and try again.",
          "Hindi kami nakakuha ng sapat na anggulo. Lumipat sa mas maliwanag na lugar at subukan muli.",
        ),
      );
      setPhase("error");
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
    setPoseHint("ok");
    setDetectionMode(null);
    setFaceCheckReason(null);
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
        <h1 className="font-display text-3xl font-semibold">{localized(language, "Face scan", "Kunan ng larawan ang mukha")}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {localized(language, "A guided 30-second scan captures five angles. Stay still, use good lighting, and avoid filters.", "May gabay na 30-segundong pagkuha ng larawan mula sa limang anggulo. Huwag gumalaw, gumamit ng maayos na ilaw, at iwasan ang mga filter.")}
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

          {streamNote && (phase === "preview" || phase === "scanning") && (
            <p className="absolute inset-x-0 top-0 bg-amber-400/95 px-3 py-1.5 text-center text-xs font-medium text-amber-950">
              {streamNote}
            </p>
          )}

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
                  {localized(language, "Camera is not on yet", "Hindi pa nakabukas ang kamera")}
                </p>
                <p className="mx-auto mt-1 max-w-xs text-sm text-primary-foreground/70">
                  {localized(language, "Allow camera access to begin the guided scan.", "Pahintulutan ang paggamit ng kamera para masimulan ang pagkuha ng larawang may gabay.")}
                </p>
                <Button onClick={startCamera} className="mt-5" size="lg" loading={startingCamera}>
                  <Camera className="h-4 w-4" aria-hidden="true" />
                  {startingCamera
                    ? localized(language, "Opening camera…", "Binubuksan ang kamera…")
                    : localized(language, "Turn on camera", "Buksan ang kamera")}
                </Button>
              </div>
            </div>
          )}

          {/* Scanning overlay */}
          {phase === "scanning" && step && (
            <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent p-5 text-white">
              <div className="flex items-center justify-between text-sm">
                <span className="rounded-full bg-white/15 px-3 py-1">
                  {localized(language, "Step", "Hakbang")} {stepIndex + 1} {localized(language, "of", "sa")} {SCAN_STEPS.length} · {localized(language, ({front:"Front",left:"Left",right:"Right",upper:"Chin up",lower:"Chin down"} as Record<string,string>)[step.id] ?? step.label, step.label)}
                </span>
                {detectionMode === "timer" ? (
                  <span className="font-display text-2xl font-semibold tabular-nums">{remaining}s</span>
                ) : detectionMode === null ? (
                  <span className="rounded-full bg-white/15 px-3 py-1 text-xs font-semibold">
                    {localized(language, "Preparing face check…", "Inihahanda ang face check…")}
                  </span>
                ) : (
                  <span className={`rounded-full px-3 py-1 text-xs font-semibold ${HINT_TONE[poseHint]}`}>
                    {localized(language, HINT_COPY[poseHint][0], HINT_COPY[poseHint][1])}
                  </span>
                )}
              </div>
              <p className="mt-2 text-sm text-white/90">{localized(language, ({front:"Look straight at the camera and make sure your whole face is visible.",left:"Slowly turn your head to the left.",right:"Slowly turn your head to the right.",upper:"Raise your chin slightly to show the upper part of your face.",lower:"Lower your chin slightly to show the lower part of your face."} as Record<string,string>)[step.id] ?? step.instruction, step.instruction)}</p>
              {detectionMode === "timer" && (
                <p className="mt-1 text-xs text-amber-300">
                  {localized(language, "Face check is unavailable — using a timer instead.", "Hindi available ang face check — timer ang gagamitin.")}
                  {faceCheckReason && (
                    <>
                      {" "}
                      <span className="text-amber-200/80">
                        ({localized(language, FAILURE_COPY[faceCheckReason][0], FAILURE_COPY[faceCheckReason][1])})
                      </span>
                    </>
                  )}
                </p>
              )}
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
                  {localized(language, "Analyzing your skin…", "Sinusuri ang iyong balat…")}
                </p>
                <p className="mx-auto mt-1 max-w-xs text-sm text-primary-foreground/70">
                  {localized(language, `AI is analyzing ${captured} captured angles. This usually takes 10–30 seconds.`, `Sinusuri ng AI ang ${captured} anggulong nakuha. Karaniwang tumatagal ito ng 10–30 segundo.`)}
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
                  {localized(language, "Something went wrong", "Nagkaroon ng problema")}
                </p>
                <p className="mx-auto mt-1 max-w-sm text-sm text-primary-foreground/70">
                  {error}
                </p>
                {errorCode === "no_credits" ? (
                  <Link href="/buy" className="mt-5 inline-block">
                    <Button size="lg">
                      <Wallet className="h-4 w-4" /> {localized(language, "Buy credits", "Bumili ng credits")}
                    </Button>
                  </Link>
                ) : (
                  <Button onClick={reset} className="mt-5" size="lg">
                    <RotateCcw className="h-4 w-4" /> {localized(language, "Try again", "Subukan muli")}
                  </Button>
                )}
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-4 p-5 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex items-center gap-3 text-sm text-muted-foreground">
            {phase === "scanning" ? (
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4 text-primary" />
                {localized(language, "Captured", "Nakuha ang")} {captured} {localized(language, "of", "sa")} {SCAN_STEPS.length}
              </span>
            ) : (
              <span className="inline-flex items-center gap-1.5">
                <ShieldCheck className="h-4 w-4 text-primary" />
                {localized(language, "Your images are processed securely and are not sold.", "Ligtas na pinoproseso ang mga larawan mo at hindi ipinagbibili.")}
              </span>
            )}
          </div>

          <div className="flex gap-2">
            {phase === "preview" && (
              <Button onClick={runScan} size="lg">
                {localized(language, "Start guided scan", "Simulan ang pagkuha ng larawang may gabay")}
              </Button>
            )}
            {phase === "scanning" && (
              <Button onClick={reset} variant="outline">
                {localized(language, "Cancel", "Kanselahin")}
              </Button>
            )}
            {phase === "error" && (
              <Button onClick={reset} variant="outline">
                {localized(language, "Start over", "Magsimula muli")}
              </Button>
            )}
          </div>
        </div>
      </div>

      <div className="card-surface p-5">
        <h2 className="font-display text-lg font-semibold">{localized(language, "Tips for a good scan", "Mga payo para sa maayos na pagkuha ng larawan")}</h2>
        <ul className="mt-3 grid gap-2 text-sm text-muted-foreground sm:grid-cols-2">
          <li>• {localized(language, "Use soft, even lighting—face a window if possible.", "Gumamit ng malambot at pantay na ilaw—humarap sa bintana kung maaari.")}</li>
          <li>• {localized(language, "Remove glasses and avoid strong or beauty filters.", "Alisin ang salamin at iwasan ang matitinding filter o pampaganda na filter.")}</li>
          <li>• {localized(language, "Keep a natural expression and hold your phone steady.", "Panatilihing natural ang ekspresyon at hawakan nang matatag ang telepono.")}</li>
          <li>• {localized(language, "Follow each on-screen instruction and turn slowly.", "Sundin ang bawat tagubilin sa screen at dahan-dahang umikot.")}</li>
        </ul>
      </div>
    </div>
  );
}
