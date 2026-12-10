import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Harecover",
    short_name: "Harecover",
    description: "Reservas y plano del salón",
    start_url: "/",
    scope: "/",
    display: "standalone",
    background_color: "#e7efe9",
    theme_color: "#0f3d3a",
    lang: "es",
    icons: [
      {
        src: "/icon-192.png",
        sizes: "192x192",
        type: "image/png",
        purpose: "any",
      },
      {
        src: "/icon-512.png",
        sizes: "512x512",
        type: "image/png",
        purpose: "any",
      },
    ],
  };
}
