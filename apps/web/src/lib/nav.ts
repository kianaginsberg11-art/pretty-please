import {
  CalendarDays,
  CalendarRange,
  CircleUserRound,
  Heart,
  LayoutDashboard,
  MessageCircle,
  Search,
  Sparkles,
  type LucideIcon,
} from "lucide-react";
import type { ActiveRole } from "@pp/core";

export interface NavItem {
  href: string;
  label: string;
  icon: LucideIcon;
}

/** Customer tabs, left to right (spec §6). Explore is the default landing page. */
export const CUSTOMER_NAV: readonly NavItem[] = [
  { href: "/explore", label: "Explore", icon: Search },
  { href: "/saved", label: "Saved", icon: Heart },
  { href: "/bookings", label: "Bookings", icon: CalendarDays },
  { href: "/inbox", label: "Inbox", icon: MessageCircle },
  { href: "/profile", label: "Profile", icon: CircleUserRound },
];

/** Technician tabs, left to right (spec §6). Dashboard is the default landing page. */
export const TECHNICIAN_NAV: readonly NavItem[] = [
  { href: "/pro", label: "Dashboard", icon: LayoutDashboard },
  { href: "/pro/calendar", label: "Calendar", icon: CalendarRange },
  { href: "/pro/services", label: "Services", icon: Sparkles },
  { href: "/pro/inbox", label: "Inbox", icon: MessageCircle },
  { href: "/pro/profile", label: "Profile", icon: CircleUserRound },
];

export const NAV_BY_ROLE: Record<ActiveRole, readonly NavItem[]> = {
  customer: CUSTOMER_NAV,
  technician: TECHNICIAN_NAV,
};

export const PROFILE_BY_ROLE: Record<ActiveRole, string> = {
  customer: "/profile",
  technician: "/pro/profile",
};

export const HOME_BY_ROLE: Record<ActiveRole, string> = {
  customer: "/explore",
  technician: "/pro",
};

/** "/pro" must only match exactly; deeper tabs match their own prefix. */
export function isActive(pathname: string, href: string): boolean {
  if (href === "/pro") return pathname === "/pro";
  return pathname === href || pathname.startsWith(`${href}/`);
}
