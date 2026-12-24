import type { Instrumentation } from "next";

/** Every error a page or API route did not handle itself. */
export const onRequestError: Instrumentation.onRequestError = async (error, request, context) => {
  if (process.env.NEXT_RUNTIME !== "nodejs") return;
  const { reportProblem } = await import("@/lib/health/problem-alert");
  // The route pattern, never the real address: addresses can hold ids and tokens.
  await reportProblem(`${request.method} ${context.routePath}`, error);
};
