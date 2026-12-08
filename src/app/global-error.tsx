"use client";

import { useEffect } from "react";

export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    void fetch("/api/log-error", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        message: error.message,
        digest: error.digest,
        path: typeof window === "undefined" ? "" : window.location.pathname,
        stack: error.stack,
      }),
      keepalive: true,
    }).catch(() => undefined);
  }, [error]);

  return (
    <html lang="fil">
      <body
        style={{
          minHeight: "100vh",
          display: "grid",
          placeItems: "center",
          fontFamily: "system-ui, sans-serif",
          padding: "24px",
          textAlign: "center",
        }}
      >
        <div>
          <h1 style={{ fontSize: "1.25rem", fontWeight: 600 }}>May problema</h1>
          <p style={{ marginTop: "8px", fontSize: "0.875rem", color: "#666" }}>
            Hindi ma-open ang app. Subukan ulit.
          </p>
          <button
            onClick={reset}
            style={{
              marginTop: "16px",
              borderRadius: "9999px",
              background: "#315f4c",
              color: "#fff",
              padding: "10px 20px",
              fontSize: "0.875rem",
              fontWeight: 500,
            }}
          >
            Subukan ulit
          </button>
        </div>
      </body>
    </html>
  );
}
