import { AdminTabs } from "./tabs";

const ITEMS = [
  { href: "/admin/settings", label: "Platform" },
  { href: "/admin/settings/colleges", label: "Colleges" },
  { href: "/admin/settings/categories", label: "Categories" },
];

export function SettingsTabs({ current }: { current: string }) {
  return <AdminTabs label="Settings sections" items={ITEMS.map((i) => ({ ...i, active: i.href === current }))} />;
}
