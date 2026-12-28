import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "Student AI",
    short_name: "Student AI",
    description: "AI chat at image generation para sa estudyanteng Pinoy.",
    lang: "fil-PH",
    start_url: "/assistant",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait-primary",
    background_color: "#f8f8f2",
    theme_color: "#315f4c",
    categories: ["education", "productivity"],
    // Long-press sa icon: derekta sa bagong chat, hindi sa listahan.
    shortcuts: [
      {
        name: "Bagong chat",
        short_name: "Bagong chat",
        description: "Magtanong agad nang walang bukas na usapan.",
        url: "/assistant?new=1",
      },
      {
        name: "Mga usapan ko",
        short_name: "Mga usapan",
        description: "Bumalik sa huling usapan.",
        url: "/assistant",
      },
    ],
    icons: [
      {
        src: "/icons/doctor-avatar-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
