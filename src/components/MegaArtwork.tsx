import { useState } from "react";

type Props = { src: string; fallback: string; alt?: string; loading?: "lazy" | "eager" };

export default function MegaArtwork({ src, fallback, alt = "", loading }: Props) {
  const [failed, setFailed] = useState<string>();
  const useFallback = failed === src;
  return <img src={useFallback ? fallback : src} alt={alt} loading={loading} decoding="async"
    onError={src !== fallback && !useFallback ? () => setFailed(src) : undefined} />;
}
