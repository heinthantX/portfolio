export type AmbientVariant = "build" | "sheets" | "field" | "graph" | "packets";

const under = (p: string, root: string) => p === root || p.startsWith(`${root}/`);

export function variantForPath(pathname: string): AmbientVariant | null {
  if (under(pathname, "/work")) return "build";
  if (under(pathname, "/notes")) return "field";
  if (under(pathname, "/resume")) return "graph";
  if (under(pathname, "/uses")) return "sheets";
  if (under(pathname, "/contact")) return "packets";
  return null;
}
