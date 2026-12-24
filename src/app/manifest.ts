import type { MetadataRoute } from "next";

export default function manifest(): MetadataRoute.Manifest {
  return {
    name: "Sigma 20 — 20-Question Math Gauntlet",
    short_name: "Sigma 20",
    description:
      "Solve 20 escalating free-form math questions across Algebra, Geometry, Statistics, Linear Equations, and Calculus.",
    start_url: "/",
    display: "standalone",
    background_color: "#070B16",
    theme_color: "#0D9488",
    icons: [
      {
        src: "/icons/icon-192.png",
        sizes: "192x192",
        type: "image/png",
      },
      {
        src: "/icons/icon-512.png",
        sizes: "512x512",
        type: "image/png",
      },
    ],
  };
}
