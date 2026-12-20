export const NAV_ITEMS = [
  { href: "/", label: "首頁", longLabel: "首頁", icon: "🏠" },
  { href: "/recipes", label: "食譜", longLabel: "食譜", icon: "📖" },
  { href: "/inventory", label: "庫存", longLabel: "食材庫存", icon: "🥚" },
  { href: "/expiry", label: "到期", longLabel: "保存期限", icon: "⏰" },
  { href: "/shopping", label: "購物", longLabel: "購物清單", icon: "🛒" },
] as const;

export function isActive(path: string, href: string) {
  return href === "/" ? path === "/" : path.startsWith(href);
}
