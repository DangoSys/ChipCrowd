import { useState } from "react";
import { useI18n } from "../i18n";

type Props = {
  images: string[];
  alt: string;
  variant?: "card" | "hero";
};

export default function ChallengeMedia({ images, alt, variant = "card" }: Props) {
  const { t } = useI18n();
  const [idx, setIdx] = useState(0);

  if (!Array.isArray(images)) {
    throw new Error("ChallengeMedia: images must be string[]");
  }

  const n = images.length;
  const src = n > 0 ? images[((idx % n) + n) % n] : null;

  function go(delta: number, e: React.MouseEvent) {
    e.preventDefault();
    e.stopPropagation();
    if (n < 2) throw new Error("ChallengeMedia: cannot switch with fewer than 2 images");
    setIdx((i) => i + delta);
  }

  return (
    <div className={`challenge-media challenge-media-${variant}`}>
      {src ? (
        <img src={src} alt={alt} className="challenge-media-img" />
      ) : (
        <div className="challenge-media-fallback" aria-hidden />
      )}
      {n > 1 && (
        <>
          <button
            type="button"
            className="challenge-media-nav prev"
            aria-label={t("prevImage")}
            onClick={(e) => go(-1, e)}
          >
            ‹
          </button>
          <button
            type="button"
            className="challenge-media-nav next"
            aria-label={t("nextImage")}
            onClick={(e) => go(1, e)}
          >
            ›
          </button>
          <div className="challenge-media-dots" aria-hidden>
            {images.map((_, i) => (
              <span key={i} className={((idx % n) + n) % n === i ? "dot active" : "dot"} />
            ))}
          </div>
        </>
      )}
    </div>
  );
}
