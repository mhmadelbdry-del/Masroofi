import { createFileRoute } from "@tanstack/react-router";

/** A five-second answer to "is this deploy attached to its database?". */
export const Route = createFileRoute("/api/health")({
  server: {
    handlers: {
      GET: async () => {
        const { dbSource } = await import("@/lib/db");
        const body = { ok: dbSource === "neon", db: dbSource };
        return new Response(JSON.stringify(body), {
          status: dbSource === "neon" ? 200 : 503,
          headers: { "content-type": "application/json", "cache-control": "no-store" },
        });
      },
    },
  },
});
