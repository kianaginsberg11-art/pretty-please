import { Brush, Droplet, Eye, Palette, Scissors, Sparkles, type LucideIcon } from "lucide-react";

/**
 * Mirrors supabase/seed.sql. Explore reads categories (and which ones have
 * listings) from the database from milestone 6; this list covers the shell.
 */
export const CATEGORIES: readonly { slug: string; name: string; icon: LucideIcon }[] = [
  { slug: "nails", name: "Nails", icon: Sparkles },
  { slug: "hair", name: "Hair", icon: Scissors },
  { slug: "lashes", name: "Lashes", icon: Eye },
  { slug: "brows", name: "Brows", icon: Brush },
  { slug: "makeup", name: "Makeup", icon: Palette },
  { slug: "skincare", name: "Skincare", icon: Droplet },
];
