const PALETTE: readonly [string, string][] = [
  ["#FDE8E4", "#F3C6B4"],
  ["#E8F0FD", "#BFD3F5"],
  ["#EAF6EC", "#BEDFC6"],
  ["#FBF1DC", "#EDD5A2"],
  ["#F3EAFB", "#D8C2F0"],
  ["#E7F5F5", "#B8DFDF"],
];

function toneFor(seed: string) {
  let hash = 0;
  for (let index = 0; index < seed.length; index += 1) {
    hash = (hash * 31 + seed.charCodeAt(index)) >>> 0;
  }
  return PALETTE[hash % PALETTE.length];
}

type Props = {
  slug: string;
  name: string;
  imageUrl?: string;
  className?: string;
};

/**
 * Larawan ng sangkap. Kung wala pang na-generate na larawan, gradient tile na
 * may unang letra — sadyang ganito para hindi mukhang sira ang layout.
 */
export function IngredientArt({ slug, name, imageUrl, className = "size-11" }: Props) {
  if (imageUrl) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={imageUrl}
        alt=""
        loading="lazy"
        className={`${className} shrink-0 rounded-xl border border-border/60 object-cover`}
      />
    );
  }

  const [from, to] = toneFor(slug || name);
  const initial = name.trim().charAt(0).toUpperCase();

  return (
    <span
      aria-hidden="true"
      className={`${className} grid shrink-0 place-items-center rounded-xl text-sm font-semibold text-foreground/50`}
      style={{ backgroundImage: `linear-gradient(135deg, ${from}, ${to})` }}
    >
      {initial || "?"}
    </span>
  );
}
