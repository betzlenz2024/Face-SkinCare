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
