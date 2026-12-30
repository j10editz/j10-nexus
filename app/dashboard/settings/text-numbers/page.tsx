import { notFound } from "next/navigation";
import { requireUser } from "@/lib/auth";
import { getUserPlatformRole } from "@/lib/workspaces/server";
import NumberRequests from "./NumberRequests";

export default async function TextNumbersPage() {
  const user = await requireUser();
  if ((await getUserPlatformRole(user.id)) !== "platform_founder") notFound();
  return <NumberRequests />;
}
