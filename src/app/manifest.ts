import type { MetadataRoute } from "next";
import { isCompetitionMode } from "@/server/edition";

export default function manifest(): MetadataRoute.Manifest {
  if (isCompetitionMode()) {
    return {
      name: "FitLah — Privacy-first AI Food Estimator",
      short_name: "FitLah",
      description:
        "Instant AI calorie, protein, carbs, fat & fibre estimates for Malaysian and South Asian meals. No sign-up, nothing saved.",
      start_url: "/",
      display: "standalone",
      background_color: "#f8faf9",
      theme_color: "#0f766e",
      orientation: "portrait",
      icons: [
        {
          src: "/icons/icon.svg",
          sizes: "any",
          type: "image/svg+xml",
          purpose: "any",
        },
        {
          src: "/icons/icon.svg",
          sizes: "512x512",
          type: "image/svg+xml",
          purpose: "maskable",
        },
      ],
    };
  }

  return {
    name: "FitLah — Conversational Nutrition & Fitness",
    short_name: "FitLah",
    description:
      "Fast, reliable Malaysian meal & fitness tracking with conversational AI and instant manual fallback.",
    start_url: "/",
    display: "standalone",
    background_color: "#f8faf9",
    theme_color: "#0f766e",
    orientation: "portrait",
    icons: [
      {
        src: "/icons/icon.svg",
        sizes: "any",
        type: "image/svg+xml",
        purpose: "any",
      },
      {
        src: "/icons/icon.svg",
        sizes: "512x512",
        type: "image/svg+xml",
        purpose: "maskable",
      },
    ],
  };
}
