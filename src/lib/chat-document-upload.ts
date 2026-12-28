export type DocumentUploadProgress =
  | { stage: "uploading"; percent: number }
  | { stage: "processing" };

export type DocumentUploadResponse = {
  ok: boolean;
  status: number;
  json: unknown;
};

/** XHR is used because fetch does not expose request-body upload progress. */
export function uploadChatDocument(
  body: FormData,
  onProgress: (progress: DocumentUploadProgress) => void,
): Promise<DocumentUploadResponse> {
  return new Promise((resolve, reject) => {
    const xhr = new XMLHttpRequest();
    xhr.open("POST", "/api/chat/documents");
    xhr.upload.addEventListener("progress", (event) => {
      if (!event.lengthComputable || event.total <= 0) return;
      const percent = Math.min(100, Math.floor((event.loaded / event.total) * 100));
      onProgress({ stage: "uploading", percent });
    });
    xhr.upload.addEventListener("load", () => onProgress({ stage: "processing" }));
    xhr.addEventListener("load", () => {
      let json: unknown = {};
      try {
        json = JSON.parse(xhr.responseText);
      } catch {
        // The caller handles an empty or invalid response as a normal failure.
      }
      resolve({ ok: xhr.status >= 200 && xhr.status < 300, status: xhr.status, json });
    });
    xhr.addEventListener("error", () => reject(new Error("Upload network error")));
    xhr.addEventListener("abort", () => reject(new Error("Upload aborted")));
    xhr.send(body);
  });
}
