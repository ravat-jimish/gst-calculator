import { brandLeaves } from "../lib/brand-mark";

export function BrandMark({ leaf }: { leaf?: keyof typeof brandLeaves }) {
  const leaves = leaf
    ? [leaf]
    : (["foundation", "growth", "prosperity"] as const);
  const viewBox =
    leaf === "foundation"
      ? "2 34 58 57"
      : leaf === "growth"
        ? "52 34 58 57"
        : leaf === "prosperity"
          ? "25 7 62 62"
          : "0 0 112 98";
  return (
    <svg
      className="brand-mark"
      viewBox={viewBox}
      aria-hidden="true"
      focusable="false"
    >
      {leaves.map((name) => (
        <path
          key={name}
          className={`brand-leaf-${name}`}
          d={brandLeaves[name]}
        />
      ))}
    </svg>
  );
}
