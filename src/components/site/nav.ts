export const nav = [
  { href: "/work", label: "Work" },
  { href: "/notes", label: "Notes" },
  { href: "/resume", label: "Résumé" },
  { href: "/uses", label: "Uses" },
  { href: "/contact", label: "Contact" },
] as const;

/** True on the page itself and on the pages under it. */
export const isActive = (path: string, href: string) =>
  path === href || path.startsWith(`${href}/`);
