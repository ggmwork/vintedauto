import sheet from "../assets/demo-products.png";
import type { PhotoTile } from "../data/images";

export function ProductPhoto({ tile, alt, className }: { tile: PhotoTile; alt: string; className?: string; loading?: string }) {
  return <span role={alt ? "img" : undefined} aria-label={alt || undefined} aria-hidden={alt ? undefined : true}
    className={className}
    style={{ display: "block", backgroundImage: `url(${sheet})`, backgroundSize: "300% 300%",
      backgroundPosition: `${tile.column * 50}% ${tile.row * 50}%`, backgroundRepeat: "no-repeat" }} />;
}
