export interface PerfectCorpMetric {
  type: string;
  ui_score: number;
  raw_score: number;
  mask_urls: string[];
}

interface ApiResponse {
  status?: number;
  data?: {
    error?: string;
    error_code?: string;
    error_message?: string;
    message?: string;
    files?: Array<{
      file_id?: string;
      requests?: Array<{ url?: string; headers?: Record<string, string> }>;
    }>;
    task_id?: string;
    task_status?: string;
    results?: { output?: unknown[] };
  };
  error?: string;
  error_code?: string;
}

const API_BASE = (process.env.PERFECT_CORP_API_BASE || "https://yce-api-01.makeupar.com/s2s/v2.0").replace(/\/$/, "");
const ACTIONS = ["acne", "age_spot", "redness", "pore", "texture", "wrinkle", "oiliness", "moisture", "skin_type"];

function apiKey() {
  const key = process.env.PERFECT_CORP_API_KEY;
  if (!key) throw new Error("PERFECT_CORP_API_KEY is not configured.");
  return key;
}

function asMetric(value: unknown): PerfectCorpMetric | null {
  if (!value || typeof value !== "object") return null;
  const item = value as Record<string, unknown>;
  const type = typeof item.type === "string" ? item.type : "";
  const ui = Number(item.ui_score);
  const raw = Number(item.raw_score);
  const maskUrls = Array.isArray(item.mask_urls) ? item.mask_urls.filter((url): url is string => typeof url === "string" && /^https:\/\//.test(url)) : [];
  if (!type || !Number.isFinite(ui) || !Number.isFinite(raw)) return null;
  return { type, ui_score: ui, raw_score: raw, mask_urls: maskUrls };
}

async function readJson(response: Response): Promise<ApiResponse> {
  const body = await response.json().catch(() => ({})) as ApiResponse;
  if (!response.ok || (typeof body.status === "number" && body.status >= 400)) {
    throw new Error(body.error || body.error_code || `Perfect Corp API request failed (${response.status}).`);
  }
  return body;
}

/** Runs one front-facing selfie through Perfect Corp's asynchronous Skin Analysis API. */
export async function analyzeWithPerfectCorp(dataUrl: string): Promise<PerfectCorpMetric[]> {
  const key = apiKey();
  const match = dataUrl.match(/^data:image\/(jpeg|png|webp);base64,([A-Za-z0-9+/]+={0,2})$/i);
  if (!match) throw new Error("The front scan image format is not supported.");
  const [, format, encoded] = match;
  const contentType = `image/${format.toLowerCase()}`;
  const bytes = Buffer.from(encoded, "base64");
  const fileName = `skinsight-${Date.now()}.${format.toLowerCase()}`;
  const authHeaders = { Authorization: `Bearer ${key}`, "Content-Type": "application/json" };

  const fileResponse = await fetch(`${API_BASE}/file`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({ files: [{ content_type: contentType, file_name: fileName, file_size: bytes.length }] }),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  const fileData = await readJson(fileResponse);
  const file = fileData.data?.files?.[0];
  const fileId = file?.file_id;
  const upload = file?.requests?.[0];
  if (!fileId || !upload?.url) throw new Error("Perfect Corp did not return an image upload destination.");

  const uploadHeaders = new Headers(upload.headers || {});
  uploadHeaders.set("Content-Type", contentType);
  uploadHeaders.set("Content-Length", String(bytes.length));
  const uploadResponse = await fetch(upload.url, {
    method: "PUT",
    headers: uploadHeaders,
    body: bytes,
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  if (!uploadResponse.ok) throw new Error(`Perfect Corp image upload failed (${uploadResponse.status}).`);

  const taskResponse = await fetch(`${API_BASE}/task/skin-analysis`, {
    method: "POST",
    headers: authHeaders,
    body: JSON.stringify({
      src_file_id: fileId,
      dst_actions: ACTIONS,
      miniserver_args: { enable_mask_overlay: true },
      format: "json",
    }),
    cache: "no-store",
    signal: AbortSignal.timeout(8_000),
  });
  const taskData = await readJson(taskResponse);
  const taskId = taskData.data?.task_id;
  if (!taskId) throw new Error("Perfect Corp did not return an analysis task ID.");

  const deadline = Date.now() + 12_000;
  while (Date.now() < deadline) {
    await new Promise((resolve) => setTimeout(resolve, 1_000));
    const resultResponse = await fetch(`${API_BASE}/task/skin-analysis/${encodeURIComponent(taskId)}`, {
      headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
      cache: "no-store",
      signal: AbortSignal.timeout(5_000),
    });
    const result = await readJson(resultResponse);
    const status = result.data?.task_status;
    if (status === "error") {
      const errorCode = result.error_code ?? result.data?.error_code;
      const errorMessage = result.error ?? result.data?.error ?? result.data?.error_message ?? result.data?.message;
      const details = [errorCode, errorMessage].filter((value): value is string => typeof value === "string" && value.length > 0);
      throw new Error(`Perfect Corp task failed${details.length ? ` (${details.join(": ")})` : " (task_status: error; provider gave no details)"}.`);
    }
    if (status === "success") {
      const metrics = (result.data?.results?.output || []).map(asMetric).filter((item): item is PerfectCorpMetric => item !== null);
      if (metrics.length === 0) throw new Error("Perfect Corp completed the scan without returning skin scores.");
      return metrics;
    }
  }
  throw new Error("Perfect Corp skin analysis timed out. Please try again.");
}
