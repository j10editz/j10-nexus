export type DashboardNavigationStatus =
  | "ready"
  | "building";

export type DashboardIconName =
  | "book"
  | "calendar"
  | "home"
  | "marketing"
  | "mascot"
  | "message"
  | "plug"
  | "review"
  | "settings"
  | "users";

export type DashboardNavigationItem = {
  id: string;
  label: string;
  description: string;
  icon: DashboardIconName;
  status: DashboardNavigationStatus;
  href?: string;
};

export type DashboardNavigationSection = {
  title: string;
  items: DashboardNavigationItem[];
};

/** Modules cut from the launch keep their pages and code. They are only left out of this list. */
export const dashboardNavigationSections: DashboardNavigationSection[] = [
  {
    title: "Every day",
    items: [
      { id: "overview", label: "Command Center", description: "What needs you today.", icon: "home", status: "ready", href: "/dashboard" },
      { id: "inbox", label: "Inbox", description: "Every customer conversation.", icon: "message", status: "ready", href: "/dashboard/inbox" },
      { id: "crm", label: "Lead Center", description: "Your customers and where each one stands.", icon: "users", status: "ready", href: "/dashboard/crm" },
      { id: "booking", label: "Booking", description: "Your schedule: add, finish, and cancel bookings.", icon: "calendar", status: "ready", href: "/dashboard/booking" },
    ],
  },
  {
    title: "Grow",
    items: [
      { id: "campaigns", label: "Campaigns", description: "Send an offer or news to many customers.", icon: "marketing", status: "ready", href: "/dashboard/marketing" },
      { id: "reviews", label: "Reviews", description: "Ask customers for a Google review.", icon: "review", status: "ready", href: "/dashboard/reviews" },
    ],
  },
  {
    title: "Set up",
    items: [
      { id: "ai-receptionist", label: "AI Receptionist", description: "How J10 answers your customers.", icon: "mascot", status: "ready", href: "/dashboard/bot-setup?tab=simulator" },
      { id: "knowledge", label: "Knowledge", description: "The facts J10 may use: services, prices, policies.", icon: "book", status: "ready", href: "/dashboard/knowledge" },
      { id: "connections", label: "Connections", description: "Connect your messages, email, calendar, and payments.", icon: "plug", status: "ready", href: "/dashboard/connections" },
    ],
  },
];

export const dashboardSettingsItem: DashboardNavigationItem = {
  id: "settings",
  label: "Settings",
  description: "Your account, plan, and team.",
  icon: "settings",
  status: "ready",
  href: "/dashboard/settings",
};

export const dashboardNavigationItems = [
  ...dashboardNavigationSections.flatMap((section) => section.items),
  dashboardSettingsItem,
];

export const readyDashboardNavigationItems = dashboardNavigationItems.filter(
  (
    item
  ): item is DashboardNavigationItem & {
    href: string;
    status: "ready";
  } => item.status === "ready" && typeof item.href === "string"
);
