import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    id: "/",
    name: "SkinSight AI by Bebet — Pangangalaga sa Balat",
    short_name: "SkinSight AI by Bebet",
    description:
      "Personal na pagsusuri at gabay sa pangangalaga ng balat, sa Filipino.",
    lang: "fil-PH",
    start_url: "/",
    scope: "/",
    display: "standalone",
    display_override: ["standalone", "minimal-ui"],
    orientation: "portrait-primary",
    background_color: "#f8f8f2",
    theme_color: "#315f4c",
    categories: ["health", "lifestyle"],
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
