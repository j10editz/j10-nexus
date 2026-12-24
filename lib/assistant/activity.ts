import type { BuddyMood } from "@/components/brand/J10Buddy";

export interface Task {
  mood: BuddyMood;
  label: string;
}

/** Requests the page makes by itself. The mascot stays out of these. */
const QUIET = /\/api\/(assistant|dashboard|workers|health|webhooks|telegram\/(health|status))|\/(read|presence|lock|heartbeat|typing|validate)\b/;

const TASKS: [RegExp, Task][] = [
  [/\/api\/(bot\/test|j10-ai|ai-tasks|ai-employees)|suggest/, { mood: "think", label: "Thinking it through" }],
  [/\/api\/bot\/config/, { mood: "run", label: "Teaching your receptionist" }],
  [/\/api\/(integrations|telegram|omnichannel|whatsapp)/, { mood: "run", label: "Checking the connection" }],
  [/\/api\/inbox/, { mood: "run", label: "Running your reply over" }],
  [/\/api\/crm\/bookings/, { mood: "run", label: "Putting it on the schedule" }],
  [/\/api\/crm/, { mood: "work", label: "Updating the customer" }],
  [/\/api\/knowledge/, { mood: "work", label: "Reading what you gave me" }],
  [/\/api\/billing/, { mood: "work", label: "Opening secure billing" }],
];

/** What the mascot should show for a request, or null to stay still. */
export function describeTask(url: string, method = "GET", origin = ""): Task | null {
  let target: URL;
  try {
    target = new URL(url, origin || "http://localhost");
  } catch {
    return null;
  }
  if (origin && target.origin !== origin) return null;
  if (!target.pathname.startsWith("/api/") || method.toUpperCase() === "GET" || QUIET.test(target.pathname)) return null;
  return TASKS.find(([pattern]) => pattern.test(target.pathname))?.[1] ?? { mood: "run", label: "On it" };
}
