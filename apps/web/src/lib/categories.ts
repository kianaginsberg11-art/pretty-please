import { Brush, Droplet, Eye, Palette, Scissors, Sparkles, Tag, type LucideIcon } from "lucide-react";

/** Icons by the name stored in service_categories.icon. Unknown names get a tag. */
const ICONS: Record<string, LucideIcon> = {
  sparkles: Sparkles,
  scissors: Scissors,
  eye: Eye,
  brush: Brush,
  palette: Palette,
  droplet: Droplet,
};

export function categoryIcon(name: string | null | undefined): LucideIcon {
  return (name && ICONS[name]) || Tag;
}

/** Mirrors supabase/seed.sql; used only where the database isn't reachable. */
export const CATEGORIES: readonly { slug: string; name: string; icon: LucideIcon }[] = [
  { slug: "nails", name: "Nails", icon: Sparkles },
  { slug: "hair", name: "Hair", icon: Scissors },
  { slug: "lashes", name: "Lashes", icon: Eye },
  { slug: "brows", name: "Brows", icon: Brush },
  { slug: "makeup", name: "Makeup", icon: Palette },
  { slug: "skincare", name: "Skincare", icon: Droplet },
];
