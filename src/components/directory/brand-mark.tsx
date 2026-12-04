"use client";

import Image from "next/image";
import { useState } from "react";
import { cn } from "~/lib/cn";

const iconPaths: Partial<Record<string, string>> = {
  openai: "/brand-marks/openai.webp",
  anthropic: "/brand-marks/anthropic.webp",
  "google-gemini": "/brand-marks/google-gemini.webp",
  deepseek: "/brand-marks/deepseek.webp",
  xai: "/brand-marks/xai.webp",
  "volcengine-ark": "/brand-marks/volcengine-ark.webp",
  stepfun: "/brand-marks/stepfun.webp",
  mistral: "/brand-marks/mistral.webp",
  "aliyun-bailian": "/brand-marks/aliyun-bailian.webp",
  hunyuan: "/brand-marks/hunyuan.webp",
  cohere: "/brand-marks/cohere.webp",
  zhipu: "/brand-marks/zhipu.webp",
  minimax: "/brand-marks/minimax.webp",
  reka: "/brand-marks/reka.webp",
  baichuan: "/brand-marks/baichuan.webp",
  "iflytek-spark": "/brand-marks/iflytek-spark.webp",
  "baidu-qianfan": "/brand-marks/baidu-qianfan.webp",
  ai21: "/brand-marks/ai21.webp",
};

const monograms: Partial<Record<string, string>> = {
  openai: "OA",
  anthropic: "AN",
  "google-gemini": "G",
  openrouter: "OR",
  deepseek: "DS",
  siliconflow: "SF",
  groq: "GQ",
  "together-ai": "TA",
};

export function BrandMark({
  slug,
  name,
  className,
  compact = false,
}: {
  slug: string;
  name: string;
  className?: string;
  compact?: boolean;
}) {
  const imagePath = iconPaths[slug];
  const [failedImagePath, setFailedImagePath] = useState<string | null>(null);
  const [loadedImagePath, setLoadedImagePath] = useState<string | null>(null);
  const showImage = imagePath !== undefined && failedImagePath !== imagePath;
  const showFallback = !showImage || loadedImagePath !== imagePath;
  const fallback = compact
    ? Array.from(name)[0]?.toUpperCase() ?? "?"
    : (monograms[slug] ?? Array.from(name).slice(0, 2).join("").toUpperCase());
  const appearance = showImage
    ? "border-slate-200 bg-white text-slate-900"
    : "border-border bg-linear-to-b from-surface-muted to-surface text-foreground";

  return (
    <span
      aria-hidden="true"
      className={cn(
        "relative inline-grid size-10 shrink-0 place-items-center overflow-hidden rounded-lg border font-mono text-xs font-semibold tracking-tight shadow-xs",
        appearance,
        className,
      )}
    >
      {showFallback ? (
        <span className="absolute inset-0 grid place-items-center">
          {fallback}
        </span>
      ) : null}
      {showImage ? (
        <Image
          alt=""
          aria-hidden="true"
          className={cn(
            "absolute inset-0 size-full object-contain",
            compact ? "p-px" : "p-1.5",
          )}
          height={64}
          onError={() => setFailedImagePath(imagePath)}
          onLoad={() => setLoadedImagePath(imagePath)}
          src={imagePath}
          unoptimized
          width={64}
        />
      ) : null}
    </span>
  );
}
