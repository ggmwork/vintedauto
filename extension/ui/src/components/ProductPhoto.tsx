import { useEffect, useRef, useState } from "react";

export function ProductPhoto({ photoId, alt, className }: { photoId: string; alt: string; className?: string }) {
  const [image, setImage] = useState<{ id: string; url: string }>();
  const url = image?.id === photoId ? image.url : undefined;
  const target = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    let active = true;
    let objectUrl: string | undefined;
    const observer = new IntersectionObserver((entries) => {
      if (!entries.some((entry) => entry.isIntersecting)) return;
      observer.disconnect();
      SalesStudioStore.read<{ blob?: Blob } | undefined>("photos", photoId).then((asset) => {
        if (!active || !asset?.blob) return;
        objectUrl = URL.createObjectURL(asset.blob);
        setImage({ id: photoId, url: objectUrl });
      }).catch(() => {});
    }, { rootMargin: "200px" });
    if (target.current) observer.observe(target.current);
    return () => { active = false; observer.disconnect(); if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [photoId]);
  return url ? <img src={url} alt={alt} className={className} loading="lazy" /> : <span ref={target} className={className} role="img" aria-label={alt + " · preview unavailable"}><span className="flex h-full items-center justify-center text-center text-[10px] text-muted-foreground">Preview unavailable</span></span>;
}
