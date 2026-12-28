import type { Dish } from "./api";

/**
 * A meal served on a banana leaf, drawn from the menu's real dishes: rice and gravies
 * nearest the diner, sides and sweets along the far edge. It stands in wherever the
 * owner has not uploaded a photograph.
 */

const mix = (a: string, share: number, b: string) => `color-mix(in oklab, var(--color-${a}) ${share}%, var(--color-${b}))`;

type Shape = "rice" | "bowl" | "mound" | "disc" | "balls" | "fritters";
interface Portion {
  shape: Shape;
  fill: string;
  fleck: string;
  near: boolean;
}

const portion = (shape: Shape, fill: string, fleck: string, near = false): Portion => ({ shape, fill, fleck, near });

const leafGreen = mix("green", 80, "spice");
const white = mix("white", 92, "spice");
const turmeric = mix("spice", 62, "white");

/** `null` for things that are not food, such as plates. */
function toPortion({ name, course }: Dish): Portion | null {
  const is = (pattern: RegExp) => pattern.test(name);
  switch (course.slug) {
    case "rice":
      if (is(/biryani/i)) return portion("rice", mix("spice", 55, "white"), "var(--color-terracotta)", true);
      if (is(/bagara/i)) return portion("rice", mix("terracotta", 26, "cream"), "var(--color-charcoal)", true);
      if (is(/pulihara/i)) return portion("rice", turmeric, "var(--color-green)", true);
      return portion("rice", white, mix("charcoal", 22, "white"), true);
    case "dal":
      return portion("bowl", mix("spice", 88, "terracotta"), "var(--color-green)", true);
    case "curries":
      return portion("mound", mix("terracotta", 88, "spice"), mix("spice", 70, "white"), true);
    case "sambar-and-rasam":
      return portion("bowl", mix("terracotta", 72, "spice"), "var(--color-green)", true);
    case "fry-items":
      return portion("mound", mix("green", 34, "spice"), "var(--color-terracotta)");
    case "chutneys":
      return portion("mound", mix("green", 26, "white"), "var(--color-charcoal)");
    case "pickles":
      return portion("mound", "var(--color-terracotta)", "var(--color-charcoal)");
    case "sweets":
      return portion("balls", mix("terracotta", 45, "spice"), mix("spice", 50, "white"));
    case "desserts":
      return portion("bowl", mix("spice", 22, "white"), "var(--color-terracotta)");
    case "starters":
      return portion("fritters", mix("spice", 78, "terracotta"), "var(--color-terracotta)");
    case "breads":
      return portion("disc", mix("spice", 38, "cream"), mix("terracotta", 60, "spice"));
    default:
      if (is(/curd|raitha/i)) return portion("bowl", "var(--color-white)", is(/raitha/i) ? "var(--color-green)" : mix("charcoal", 12, "white"));
      if (is(/papad/i)) return portion("disc", mix("spice", 24, "white"), mix("spice", 90, "terracotta"));
      return null;
  }
}

const RADIUS: Record<Shape, number> = { rice: 44, bowl: 29, mound: 29, disc: 35, balls: 25, fritters: 29 };

/** Evenly spread but irregular points in a circle; the same every render. */
const scatter = (count: number, radius: number, seed: number) =>
  Array.from({ length: count }, (_, i) => {
    const angle = i * 2.39996 + seed;
    const distance = radius * Math.sqrt((i + 0.5) / count);
    return { x: round(Math.cos(angle) * distance), y: round(Math.sin(angle) * distance), turn: Math.round((angle * 57) % 180) };
  });
const round = (n: number) => Math.round(n * 10) / 10;

/** A soft, uneven blob, so heaps of food do not look stamped out. */
function blob(radius: number, seed: number) {
  const points = Array.from({ length: 9 }, (_, i) => {
    const angle = (i / 9) * Math.PI * 2;
    const r = radius * (1 + 0.075 * Math.sin(i * 2.7 + seed * 1.9));
    return [round(Math.cos(angle) * r), round(Math.sin(angle) * r)] as const;
  });
  const middle = (i: number) => {
    const a = points[i % 9]!;
    const b = points[(i + 1) % 9]!;
    return `${round((a[0] + b[0]) / 2)} ${round((a[1] + b[1]) / 2)}`;
  };
  return `M${middle(8)}${points.map((p, i) => `Q${p[0]} ${p[1]} ${middle(i)}`).join("")}Z`;
}

function Food({ shape, fill, fleck, seed }: Portion & { seed: number }) {
  const r = RADIUS[shape];
  switch (shape) {
    case "rice":
      return (
        <>
          <path d={blob(r, seed)} fill={fill} />
          {scatter(34, r * 0.88, seed).map((p, i) => (
            <rect key={i} x={-3.2} y={-0.9} width={6.4} height={1.8} rx={0.9} fill={i % 5 === 0 ? fleck : "var(--color-white)"} opacity={i % 5 === 0 ? 0.75 : 0.8} transform={`translate(${p.x} ${p.y}) rotate(${p.turn})`} />
          ))}
        </>
      );
    case "bowl":
      return (
        <>
          <circle r={r} fill={mix("charcoal", 22, "white")} />
          <circle r={r - 2} fill={mix("charcoal", 7, "white")} />
          <circle r={r - 6} fill={fill} />
          {scatter(7, r - 12, seed).map((p, i) => (
            <circle key={i} cx={p.x} cy={p.y} r={i % 2 ? 1.6 : 2.3} fill={fleck} opacity={0.7} />
          ))}
          <path d={`M${-(r - 11)} -4 A${r - 10} ${r - 10} 0 0 1 -5 ${-(r - 11)}`} fill="none" stroke="var(--color-white)" strokeWidth={2} strokeLinecap="round" opacity={0.6} />
        </>
      );
    case "mound":
      return (
        <>
          <path d={blob(r, seed)} fill={fill} />
          <path d={blob(r * 0.68, seed + 2)} fill="var(--color-white)" opacity={0.12} />
          {scatter(9, r * 0.75, seed).map((p, i) => (
            <rect key={i} x={-3.5} y={-2.5} width={7} height={5} rx={2} fill={fleck} opacity={0.65} transform={`translate(${p.x} ${p.y}) rotate(${p.turn})`} />
          ))}
        </>
      );
    case "disc":
      return (
        <>
          <path d={blob(r, seed)} fill={fill} />
          {scatter(13, r * 0.82, seed).map((p, i) => (
            <ellipse key={i} cx={p.x} cy={p.y} rx={i % 3 ? 2 : 4} ry={i % 3 ? 1.6 : 2.8} fill={fleck} opacity={0.6} />
          ))}
        </>
      );
    case "balls":
      return [
        [-12, 6],
        [12, 7],
        [0, -11],
      ].map(([x, y]) => (
        <g key={x} transform={`translate(${x} ${y})`}>
          <circle r={12.5} fill={fill} />
          <circle cx={-3.5} cy={-4} r={3.6} fill={fleck} opacity={0.7} />
        </g>
      ));
    case "fritters":
      return [-15, 0, 15].map((x, i) => (
        <g key={x} transform={`translate(${x} ${i === 1 ? -3 : 3}) rotate(${14 + i * 7})`}>
          <rect x={-6.5} y={-23} width={13} height={46} rx={6.5} fill={fill} />
          {scatter(5, 5, i).map((p, j) => (
            <circle key={j} cx={p.x * 0.7} cy={p.y * 3} r={1.5} fill={fleck} opacity={0.6} />
          ))}
        </g>
      ));
  }
}

/** Spaces a row so that gaps, not centres, are equal. */
function place(row: Portion[], from: number, to: number, y: number) {
  const widths = row.map((p) => RADIUS[p.shape] * 2);
  const used = widths.reduce((sum, w) => sum + w, 0);
  // A row that is too full shrinks; a sparse one keeps its portions together.
  const scale = Math.min(1, (to - from - (row.length - 1) * 6) / used);
  const gap = row.length > 1 ? Math.min(34, (to - from - used * scale) / (row.length - 1)) : 0;
  let x = from + (to - from - used * scale - gap * (row.length - 1)) / 2;
  return row.map((p, i) => {
    const width = widths[i]! * scale;
    const centre = x + width / 2;
    x += width + gap;
    return { ...p, x: round(centre), y: y + (i % 2 ? 5 : -5), scale: round(scale * 100) / 100 };
  });
}

const VEINS = Array.from({ length: 25 }, (_, i) => 62 + i * 24);

export function LeafMeal({ dishes, label, className }: { dishes: Dish[]; label: string; className?: string }) {
  const portions = dishes.map(toPortion).filter((p) => p !== null);
  const placed = [
    ...place(portions.filter((p) => !p.near), 128, 628, 100),
    ...place(portions.filter((p) => p.near), 112, 628, 252),
  ];
  // Every leaf has the same outline, so repeating this id on a page is harmless.
  return (
    <svg viewBox="0 0 660 360" role="img" aria-label={label} className={className} preserveAspectRatio="xMidYMid slice">
      <defs>
        <clipPath id="leaf-outline">
          <path d="M8 184C70 74 210 28 390 24C500 22 600 26 660 30V334C590 340 480 342 380 338C210 332 72 288 8 184Z" />
        </clipPath>
      </defs>
      <g clipPath="url(#leaf-outline)">
        <rect width={660} height={360} fill={leafGreen} />
        <rect y={180} width={660} height={180} fill="var(--color-green)" opacity={0.14} />
        <g fill="none" stroke="var(--color-green)" strokeOpacity={0.4} strokeWidth={1.4}>
          {VEINS.map((x) => (
            <path key={x} d={`M${x} 182Q${x + 18} 90 ${x + 62} 10M${x} 182Q${x + 18} 270 ${x + 62} 350`} />
          ))}
        </g>
        <path d="M8 184Q330 176 660 181" stroke={mix("green", 48, "spice")} strokeWidth={8} fill="none" />
      </g>
      {placed.map((p, i) => (
        <g key={i} transform={`translate(${p.x} ${p.y}) scale(${p.scale})`}>
          <ellipse cx={2} cy={5} rx={RADIUS[p.shape]} ry={RADIUS[p.shape]} fill="var(--color-green)" opacity={0.32} />
          <Food {...p} seed={i + 1} />
        </g>
      ))}
    </svg>
  );
}

const DISCS = [mix("terracotta", 38, "white"), mix("spice", 55, "white"), mix("green", 32, "white"), mix("spice", 34, "cream")];
const SPOTS = [[-17, -15], [18, -14], [0, 18]] as const;

/** A round picture of up to three dishes, for a category. `isNew` stands for a menu that is still to be made. */
export function PlateIcon({ dishes, tone, isNew }: { dishes: Dish[]; tone: number; isNew?: boolean }) {
  const drawn = dishes.map(toPortion).filter((p) => p !== null);
  const portions = [...new Map(drawn.map((p) => [p.shape + p.fill, p])).values()].slice(0, 3);
  // Something to look at where a dish is of a kind that has no drawing of its own.
  if (portions.length === 0) portions.push(portion("mound", mix("terracotta", 60, "spice"), mix("spice", 70, "white")));
  return (
    <svg viewBox="0 0 160 160" aria-hidden className="size-full">
      <ellipse cx={80} cy={150} rx={48} ry={5} fill="var(--color-charcoal)" opacity={0.12} />
      <circle cx={80} cy={74} r={70} fill={DISCS[tone % DISCS.length]} />
      <circle cx={80} cy={76} r={52} fill="var(--color-charcoal)" opacity={0.1} />
      <circle cx={80} cy={73} r={52} fill="var(--color-white)" />
      <circle cx={80} cy={73} r={45} fill="none" stroke="var(--color-line)" strokeWidth={1.5} />
      {isNew ? (
        <path d="M80 52v42M59 73h42" stroke="var(--color-terracotta)" strokeWidth={9} strokeLinecap="round" />
      ) : portions.length === 1 ? (
        <g transform={`translate(80 73) scale(${Math.round(3800 / RADIUS[portions[0]!.shape]) / 100})`}>
          <Food {...portions[0]!} seed={tone + 1} />
        </g>
      ) : (
        portions.map((p, i) => (
          <g key={i} transform={`translate(${80 + SPOTS[i]![0]} ${73 + SPOTS[i]![1]}) scale(${Math.round(1750 / RADIUS[p.shape]) / 100})`}>
            <Food {...p} seed={tone + i + 1} />
          </g>
        ))
      )}
    </svg>
  );
}
