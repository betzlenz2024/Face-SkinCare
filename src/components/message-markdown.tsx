"use client";

import ReactMarkdown from "react-markdown";
import remarkGfm from "remark-gfm";

/**
 * Ang sagot ng model ay markdown. Dati, hilaw itong lumalabas — `###`, `**`,
 * at buong URL na umaapaw sa bubble.
 *
 * Walang `rehype-raw` dito, kaya hindi kailanman nagre-render ng HTML mula sa
 * model o sa search result — text, link, at formatting lang.
 */
/**
 * Naglalabas paminsan ang model ng `**[[Title](url)]**` — doble ang bracket,
 * kaya may literal na `[` na lumalabas sa screen. Inaayos ito bago i-render.
 */
function tidy(content: string) {
  return content.replace(/\[\[([^\]\n]+)\]\(([^)\s]+)\)\]/g, "[$1]($2)");
}

export function MessageMarkdown({ content }: { content: string }) {
  return (
    <div className="space-y-2 break-words [overflow-wrap:anywhere]">
      <ReactMarkdown
        remarkPlugins={[remarkGfm]}
        components={{
          p: ({ children }) => <p className="leading-relaxed">{children}</p>,
          h1: ({ children }) => <h1 className="mt-3 mb-1 font-display text-base font-semibold first:mt-0">{children}</h1>,
          h2: ({ children }) => <h2 className="mt-3 mb-1 font-display text-base font-semibold first:mt-0">{children}</h2>,
          h3: ({ children }) => <h3 className="mt-3 mb-1 text-sm font-semibold first:mt-0">{children}</h3>,
          h4: ({ children }) => <h4 className="mt-2 mb-1 text-sm font-semibold first:mt-0">{children}</h4>,
          strong: ({ children }) => <strong className="font-semibold text-foreground">{children}</strong>,
          em: ({ children }) => <em className="italic">{children}</em>,
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              className="font-medium break-all text-primary underline decoration-1 underline-offset-2 hover:decoration-2"
            >
              {children}
            </a>
          ),
          ul: ({ children }) => <ul className="list-disc space-y-1 pl-4 marker:text-primary/70">{children}</ul>,
          ol: ({ children }) => <ol className="list-decimal space-y-1 pl-4 marker:text-primary/70">{children}</ol>,
          li: ({ children }) => <li className="pl-0.5 leading-relaxed">{children}</li>,
          code: ({ children }) => (
            <code className="rounded bg-background/70 px-1 py-0.5 font-mono text-[0.85em]">{children}</code>
          ),
          pre: ({ children }) => (
            <pre className="overflow-x-auto rounded-lg bg-background/70 p-2 text-xs">{children}</pre>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-2 border-border pl-3 text-muted-foreground">{children}</blockquote>
          ),
          hr: () => <hr className="my-3 border-border" />,
          table: ({ children }) => (
            <div className="overflow-x-auto">
              <table className="w-full border-collapse text-xs">{children}</table>
            </div>
          ),
          th: ({ children }) => <th className="border-b border-border px-2 py-1 text-left font-semibold">{children}</th>,
          td: ({ children }) => <td className="border-b border-border/60 px-2 py-1 align-top">{children}</td>,
        }}
      >
        {tidy(content)}
      </ReactMarkdown>
    </div>
  );
}
