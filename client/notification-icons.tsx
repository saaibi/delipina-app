import ReceiptLong from "@mui/icons-material/ReceiptLong";
import Payments from "@mui/icons-material/Payments";
import LocalShipping from "@mui/icons-material/LocalShipping";
import Restaurant from "@mui/icons-material/Restaurant";
import Warehouse from "@mui/icons-material/Warehouse";
import Inventory from "@mui/icons-material/Inventory";
import Insights from "@mui/icons-material/Insights";
import CalendarMonth from "@mui/icons-material/CalendarMonth";
import Settings from "@mui/icons-material/Settings";
import NotificationsOutlined from "@mui/icons-material/NotificationsOutlined";
import Campaign from "@mui/icons-material/Campaign";

const icons = {
  announcements: Campaign,
  orders: ReceiptLong,
  credits: Payments,
  portfolio: Payments,
  payments: Payments,
  deliveries: LocalShipping,
  plant: Restaurant,
  inventory: Warehouse,
  catalog: Inventory,
  analytics: Insights,
  audit: ReceiptLong,
  days: CalendarMonth,
  settings: Settings,
};
export function NotificationIcon({ module }: { module?: string }) {
  const Icon = icons[module] || NotificationsOutlined;
  return <Icon color="primary" aria-hidden="true" />;
}
