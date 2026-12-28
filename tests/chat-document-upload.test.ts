import { afterEach, describe, expect, it, vi } from "vitest";
import { uploadChatDocument, type DocumentUploadProgress } from "@/lib/chat-document-upload";

afterEach(() => vi.unstubAllGlobals());

describe("uploadChatDocument", () => {
  it("reports upload percent, then processing, and resolves the server response", async () => {
    const sent: DocumentUploadProgress[] = [];
    let requestedUrl = "";
    const XhrMock = class extends EventTarget {
      upload = new EventTarget();
      status = 201;
      responseText = JSON.stringify({ document: { id: "doc-1" } });
      open(method: string, url: string) {
        expect(method).toBe("POST");
        requestedUrl = url;
      }
      send(body: FormData) {
        expect(body).toBeInstanceOf(FormData);
        const progress = Object.assign(new Event("progress"), {
          lengthComputable: true,
          loaded: 3,
          total: 4,
        });
        this.upload.dispatchEvent(progress);
        this.upload.dispatchEvent(new Event("load"));
        this.dispatchEvent(new Event("load"));
      }
    };
    vi.stubGlobal("XMLHttpRequest", XhrMock);

    const result = await uploadChatDocument(new FormData(), (progress) => sent.push(progress));

    expect(requestedUrl).toBe("/api/chat/documents");
    expect(sent).toEqual([{ stage: "uploading", percent: 75 }, { stage: "processing" }]);
    expect(result).toEqual({
      ok: true,
      status: 201,
      json: { document: { id: "doc-1" } },
    });
  });
});
