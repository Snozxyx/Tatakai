import { useEffect, useRef, useState, type RefObject } from "react";
import { Download, Share2 } from "lucide-react";
import type { WrappedData } from "./wrappedData";

import { loadWrappedArtwork as loadArt } from "./artworkSources";

type PosterFormat = "portrait" | "story";
function imageFit(
  ctx: CanvasRenderingContext2D,
  image: HTMLImageElement,
  x: number,
  y: number,
  w: number,
  h: number,
  cover = false
) {
  const scale = cover
    ? Math.max(w / image.width, h / image.height)
    : Math.min(w / image.width, h / image.height);
  ctx.save();
  ctx.beginPath();
  ctx.rect(x, y, w, h);
  ctx.clip();
  ctx.drawImage(
    image,
    x + (w - image.width * scale) / 2,
    y + (h - image.height * scale) / 2,
    image.width * scale,
    image.height * scale
  );
  ctx.restore();
}
async function renderWrappedPoster(
  canvas: HTMLCanvasElement,
  data: WrappedData,
  format: PosterFormat,
  shareUrl?: string
) {
  await Promise.all([
    document.fonts.load('500 100px "Cormorant Garamond"'),
    document.fonts.load('italic 100px "Instrument Serif"'),
    document.fonts.load('400 25px "DM Sans"'),
  ]);
  const works = [
    ...data.favourites
      .slice(0, 3)
      .map((item) => ({ label: "YOUR ANIME", ...item })),
    ...(data.manga.titles[0]
      ? [{ label: "BETWEEN THE PANELS", ...data.manga.titles[0] }]
      : []),
    ...(data.novels.titles[0]
      ? [{ label: "ONE MORE CHAPTER", ...data.novels.titles[0] }]
      : []),
  ].slice(0, 5);
  const [background, ...images] = await Promise.all(
    ["/wrapped/hero.webp", ...works.map((item) => item.image)].map((src) =>
      loadArt(src)
    )
  );
  canvas.width = 1080;
  canvas.height = format === "story" ? 1920 : 1350;
  const ctx = canvas.getContext("2d");
  if (!ctx) throw new Error("Canvas unavailable");
  const h = canvas.height;
  ctx.fillStyle = "#142e35";
  ctx.fillRect(0, 0, 1080, h);
  if (background) imageFit(ctx, background, 0, 0, 1080, h * 0.74, true);
  const shade = ctx.createLinearGradient(0, 0, 0, h);
  shade.addColorStop(0, "#102d3577");
  shade.addColorStop(0.3, "#102d3566");
  shade.addColorStop(0.66, "#142e35ef");
  shade.addColorStop(1, "#142e35");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, 1080, h);
  ctx.strokeStyle = "#f8efd480";
  ctx.lineWidth = 1;
  ctx.strokeRect(35, 35, 1010, h - 70);
  const text = (
    value: string,
    x: number,
    y: number,
    font: string,
    color = "#fff5e6",
    max = 920
  ) => {
    ctx.font = font;
    ctx.fillStyle = color;
    ctx.fillText(value, x, y, max);
  };
  ctx.textAlign = "left";
  text("tatakai.", 76, 102, '600 38px "DM Sans"');
  ctx.textAlign = "right";
  text(
    `WRAPPED ${data.year}${data.demo ? " / DEMO" : ""}`,
    1004,
    96,
    '400 19px "DM Sans"'
  );
  ctx.textAlign = "center";
  const story = format === "story";
  text("A YEAR IN ANOTHER WORLD", 540, story ? 190 : 162, '400 17px "DM Sans"');
  text("A year in", 540, story ? 300 : 262,
    `500 ${story ? 114 : 104}px "Cormorant Garamond"`);
  text("other worlds.", 540, story ? 420 : 363,
    `italic ${story ? 130 : 114}px "Instrument Serif"`);
  text("STARRING", 540, story ? 482 : 410, '400 12px "DM Sans"', "#eadcba");
  text(data.name, 540, story ? 534 : 453,
    `500 ${story ? 42 : 36}px "DM Sans"`, "#fff5e6", 860);
  const collageY = story ? 590 : 505;
  const primary = works[0] ? { ...works[0], image: images[0] } : null;
  const secondary = works
    .slice(1)
    .map((item, index) => ({ ...item, image: images[index + 1] }));
  const primaryH = story ? 420 : 220;
  const rowY = collageY + primaryH + 26;
  const rowH = story ? 260 : 155;
  if (!works.length) {
    ctx.strokeStyle = "#f8efd470";
    for (let i = 0; i < 7; i++) {
      const x = 190 + i * 115,
        y = collageY + 80 + (i % 2) * 90;
      ctx.beginPath();
      ctx.arc(x, y, 3, 0, Math.PI * 2);
      ctx.stroke();
      if (i) {
        ctx.beginPath();
        ctx.moveTo(x - 115, collageY + 80 + ((i - 1) % 2) * 90);
        ctx.lineTo(x, y);
        ctx.stroke();
      }
    }
    text(
      "Your next favourite world is waiting.",
      540,
      collageY + 150,
      'italic 35px "Instrument Serif"'
    );
  }
  // A stable little constellation, unique to this name and collection size.
  const seed = [...data.name].reduce(
    (sum, c) => sum + c.charCodeAt(0),
    data.anime + data.manga.total * 7 + data.novels.total * 13
  );
  ctx.strokeStyle = "#eee4c344";
  ctx.fillStyle = "#fff4d9";
  const points = Array.from({ length: 6 }, (_, i) => ({
    x: 95 + i * 177,
    y: collageY - 20 + ((seed + i * 37) % 10),
  }));
  points.forEach((point, i) => {
    ctx.beginPath();
    ctx.arc(point.x, point.y, i % 2 ? 2 : 3, 0, Math.PI * 2);
    ctx.fill();
    if (i) {
      ctx.beginPath();
      ctx.moveTo(points[i - 1].x, points[i - 1].y);
      ctx.lineTo(point.x, point.y);
      ctx.stroke();
    }
  });
  if (primary) {
    ctx.fillStyle = "#132b32";
    ctx.fillRect(68, collageY - 8, 944, primaryH + 16);
    ctx.strokeStyle = "#eadcba99";
    ctx.strokeRect(68, collageY - 8, 944, primaryH + 16);
    if (primary.image || background)
      imageFit(
        ctx,
        primary.image || background!,
        76,
        collageY,
        928,
        primaryH,
        true
      );
    const leadShade = ctx.createLinearGradient(
      0,
      collageY + primaryH * 0.38,
      0,
      collageY + primaryH
    );
    leadShade.addColorStop(0, "#102d3500");
    leadShade.addColorStop(1, "#102d35df");
    ctx.fillStyle = leadShade;
    ctx.fillRect(76, collageY, 928, primaryH);
    ctx.textAlign = "left";
    text(
      primary.label,
      104,
      collageY + primaryH - 76,
      '400 14px "DM Sans"',
      "#eadcba"
    );
    text(
      primary.title,
      104,
      collageY + primaryH - 30,
      '500 42px "Cormorant Garamond"',
      "#fff5e6",
      850
    );
  }
  const cardGap = 18;
  const cardW =
    (928 - (secondary.length - 1) * cardGap) / Math.max(secondary.length, 1);
  secondary.forEach((item, i) => {
    const x = 76 + i * (cardW + cardGap);
    ctx.fillStyle = "#132b32";
    ctx.fillRect(x - 5, rowY - 5, cardW + 10, rowH + 10);
    ctx.strokeStyle = "#eadcba88";
    ctx.strokeRect(x - 5, rowY - 5, cardW + 10, rowH + 10);
    if (item.image || background)
      imageFit(
        ctx,
        item.image || background!,
        x,
        rowY,
        cardW,
        rowH * 0.64,
        true
      );
    ctx.textAlign = "left";
    text(
      item.label,
      x + 9,
      rowY + rowH * 0.64 + 23,
      '400 9px "DM Sans"',
      "#e4d2ad",
      cardW - 16
    );
    text(
      item.title,
      x + 9,
      rowY + rowH * 0.64 + 49,
      '500 18px "Cormorant Garamond"',
      "#fff5e6",
      cardW - 16
    );
  });
  const statY = h - 365;
  ctx.strokeStyle = "#eadcba66";
  ctx.beginPath();
  ctx.moveTo(76, statY - 60);
  ctx.lineTo(1004, statY - 60);
  ctx.stroke();
  const stats = [
    ...(data.anime || (!data.manga.total && !data.novels.total)
      ? [
          {
            label: "ANIME",
            value: data.anime,
            detail: `${data.episodes.toLocaleString()} episodes · ${
              data.hours
            } recorded hours`,
          },
        ]
      : []),
    ...(data.manga.total
      ? [
          {
            label: "MANGA LIBRARY",
            value: data.manga.total,
            detail: `${data.manga.completed} completed · ${data.manga.reading} reading`,
          },
        ]
      : []),
    ...(data.novels.total
      ? [
          {
            label: "NOVEL LIBRARY",
            value: data.novels.total,
            detail: `${data.novels.completed} completed · ${data.novels.reading} reading`,
          },
        ]
      : []),
  ];
  ctx.textAlign = "center";
  stats.forEach((stat, i) => {
    const x = 80 + ((i + 0.5) * 920) / stats.length;
    text(stat.label, x, statY - 20, '400 15px "DM Sans"', "#e4d2ad", 285);
    text(
      stat.value.toLocaleString(),
      x,
      statY + 65,
      '500 85px "Cormorant Garamond"'
    );
    text(stat.detail, x, statY + 105, '400 16px "DM Sans"', "#e3e3d6", 285);
  });
  text(data.personality, 540, h - 182, 'italic 65px "Instrument Serif"');
  text(
    "Every story leaves a little of itself in you.",
    540,
    h - 130,
    '400 19px "DM Sans"'
  );
  ctx.strokeStyle = "#eadcba55";
  ctx.beginPath();
  ctx.moveTo(76, h - 106);
  ctx.lineTo(1004, h - 106);
  ctx.stroke();
  ctx.textAlign = "left";
  text(
    `2026 ANIME ACTIVITY${
      data.manga.total || data.novels.total ? " · READING LIBRARY SNAPSHOT" : ""
    }`,
    76,
    h - 84,
    '400 11px "DM Sans"',
    "#d0d6ca"
  );
  text(shareUrl ? "REVISIT YOUR YEAR" : "A TATAKAI ORIGINAL", 76, h - 60,
    '400 10px "DM Sans"', "#d0d6ca", 260);
  let address = "tatakai.app";
  if (shareUrl) {
    try {
      const url = new URL(shareUrl);
      address = `${url.host}${decodeURI(url.pathname)}`;
    } catch {
      address = shareUrl.replace(/^https?:\/\//i, "");
    }
  }
  ctx.textAlign = "right";
  text(address, 1004, h - 60, '400 17px "DM Sans"', "#e4d2ad", 650);
  return works.some((_work, index) => !images[index]);
}
export function WrappedPoster({
  data,
  shareUrl,
  canvasRef,
}: {
  data: WrappedData;
  shareUrl?: string;
  canvasRef?: RefObject<HTMLCanvasElement | null>;
}) {
  const fallbackCanvas = useRef<HTMLCanvasElement>(null);
  const targetCanvas = canvasRef || fallbackCanvas;
  const [format, setFormat] = useState<PosterFormat>("portrait"),
    [ready, setReady] = useState(false),
    [status, setStatus] = useState(""),
    [retry, setRetry] = useState(0);
  useEffect(() => {
    let active = true;
    const currentCanvas = targetCanvas.current;
    setReady(false);
    if (currentCanvas) currentCanvas.dataset.ready = "false";
    setStatus("Preparing your film poster…");
    const buffer = document.createElement("canvas");
    void renderWrappedPoster(buffer, data, format, shareUrl)
      .then((missing) => {
        if (!active || !currentCanvas) return;
        currentCanvas.width = buffer.width;
        currentCanvas.height = buffer.height;
        currentCanvas.getContext("2d")!.drawImage(buffer, 0, 0);
        setReady(true);
        currentCanvas.dataset.ready = "true";
        setStatus(
          missing
            ? "Some artwork couldn’t load. Your poster is ready with a scenery fallback."
            : ""
        );
      })
      .catch(() => {
        if (active)
          setStatus("Couldn’t prepare your poster. Please try again.");
      });
    return () => {
      active = false;
    };
  }, [data, format, retry, shareUrl, targetCanvas]);
  async function save(share = false) {
    try {
      if (!ready || !targetCanvas.current) return;
      const blob = await new Promise<Blob>((resolve, reject) =>
        targetCanvas.current!.toBlob(
          (b) => (b ? resolve(b) : reject(Error("Export failed"))),
          "image/png"
        )
      );
      const file = new File([blob], `tatakai-wrapped-2026-${format}.png`, {
        type: "image/png",
      });
      if (share && navigator.canShare?.({ files: [file] })) {
        await navigator.share({
          files: [file],
          title: "My Tatakai Wrapped 2026",
        });
        setStatus("Your story, shared.");
      } else {
        const url = URL.createObjectURL(blob),
          a = document.createElement("a");
        a.href = url;
        a.download = file.name;
        a.click();
        setTimeout(() => URL.revokeObjectURL(url), 30000);
        setStatus(
          share
            ? "Sharing isn’t supported here. Your poster was downloaded."
            : "Your film poster is ready."
        );
      }
    } catch (error) {
      if ((error as Error).name !== "AbortError")
        setStatus("Couldn’t export your poster. Please try again.");
    }
  }
  return (
    <div className="wr-film-poster">
      <div
        className="wr-poster-formats"
        role="group"
        aria-label="Poster format"
      >
        <button
          aria-pressed={format === "portrait"}
          onClick={() => setFormat("portrait")}
        >
          Portrait <span>4:5</span>
        </button>
        <button
          aria-pressed={format === "story"}
          onClick={() => setFormat("story")}
        >
          Story <span>9:16</span>
        </button>
      </div>
      <canvas
        ref={targetCanvas}
        className="wr-poster-canvas"
        width={1080}
        height={format === "story" ? 1920 : 1350}
        role="img"
        aria-label={`${data.name}’s ${data.personality} film poster. ${data.anime} anime, ${data.manga.total} manga titles, ${data.novels.total} novels.`}
      />
      <div className="wr-share-actions">
        <button className="wr-primary" disabled={!ready} onClick={() => save()}>
          <Download size={16} />
          Save your film poster
        </button>
        <button
          className="wr-secondary"
          disabled={!ready}
          onClick={() => save(true)}
        >
          <Share2 size={16} />
          Share image
        </button>
      </div>
      <p className="wr-status" role="status">
        {status}
      </p>
      {status.includes("couldn’t") || status.includes("Couldn’t") ? (
        <button
          className="wr-text-button"
          onClick={() => setRetry((v) => v + 1)}
        >
          Retry artwork
        </button>
      ) : null}
    </div>
  );
}
