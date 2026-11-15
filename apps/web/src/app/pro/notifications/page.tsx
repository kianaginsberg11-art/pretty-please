import { NotificationList } from "@/components/notifications/notification-list";

export const metadata = { title: "Notifications" };

export default function ProNotificationsPage() {
  return <NotificationList path="/pro/notifications" />;
}
