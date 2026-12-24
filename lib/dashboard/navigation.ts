export type DashboardNavigationStatus =
  | "ready"
  | "building";

export type DashboardIconName =
  | "activity"
  | "analytics"
  | "automation"
  | "bot"
  | "brain"
  | "briefcase"
  | "commerce"
  | "dashboard"
  | "finance"
  | "globe"
  | "marketing"
  | "message"
  | "monogram"
  | "palette"
  | "plug"
  | "settings"
  | "sparkles"
  | "store"
  | "users"
  | "workflow";

export type DashboardNavigationItem = {
  id: string;
  label: string;
  description: string;
  icon: DashboardIconName;
  status: DashboardNavigationStatus;
  href?: string;
  featured?: boolean;
};

export type DashboardNavigationSection = {
  title: string;
  items: DashboardNavigationItem[];
};

/** Modules cut from the launch keep their pages and code. They are only left out of this list. */
export const dashboardNavigationSections: DashboardNavigationSection[] = [
  {
    title: "PRIMARY PRODUCTS",
    items: [
      {
        id: "overview",
        label: "Command Center",
        description: "Revenue command center & operations overview.",
        icon: "monogram",
        status: "ready",
        href: "/dashboard",
        featured: true,
      },
      {
        id: "inbox",
        label: "J10 Inbox",
        description: "Customer conversations requiring attention.",
        icon: "message",
        status: "ready",
        href: "/dashboard/inbox",
      },
      {
        id: "crm",
        label: "Lead Center",
        description: "Customer context, pipeline, and follow-up.",
        icon: "users",
        status: "ready",
        href: "/dashboard/crm",
      },
      {
        id: "booking",
        label: "J10 Booking",
        description: "Your schedule: add, finish, and cancel jobs.",
        icon: "activity",
        status: "ready",
        href: "/dashboard/booking",
      },
      {
        id: "ai-receptionist",
        label: "AI Receptionist",
        description: "Message replies, qualification, and handoff.",
        icon: "bot",
        status: "ready",
        href: "/dashboard/bot-setup?tab=simulator",
      },
    ],
  },
  {
    title: "SUPPORTING",
    items: [
      { id: "connections", label: "Connections", description: "Connect messaging, email, calendars, and payments.", icon: "plug", status: "ready", href: "/dashboard/connections" },
      { id: "knowledge", label: "Knowledge", description: "Services, prices, policies, and business answers.", icon: "brain", status: "ready", href: "/dashboard/knowledge" },
      { id: "campaigns", label: "Campaigns", description: "Reactivation, offers, broadcasts, and follow-up.", icon: "marketing", status: "ready", href: "/dashboard/marketing" },
      { id: "reviews", label: "Reviews", description: "Ask customers for a Google review.", icon: "sparkles", status: "ready", href: "/dashboard/reviews" },
    ],
  },
];

export const dashboardSettingsItem: DashboardNavigationItem = {
  id: "settings",
  label: "Settings",
  description: "Manage the J10 workspace, integrations, and runtime tools.",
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
