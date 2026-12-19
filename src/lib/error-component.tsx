import type { ErrorComponentProps } from "@tanstack/react-router";
import { TriangleAlert, WifiOff } from "lucide-react";

/**
 * A screen whose file never made it onto the phone cannot be imported. That is a
 * different story from a broken page, and it is the one a phone with no network
 * runs into, so it gets its own words instead of a stack message.
 */
const MISSING_FILE =
  /dynamically imported module|Importing a module script failed|error loading dynamically imported module|Failed to fetch/i;

function messageOf(error: unknown): string {
  if (error instanceof Error) return error.message;
  if (typeof error === "string") return error;
  return "";
}

export function AppErrorComponent({ error }: ErrorComponentProps) {
  const message = messageOf(error);
  if (MISSING_FILE.test(message)) {
    const offline = typeof navigator !== "undefined" && navigator.onLine === false;
    return (
      <main className="flex min-h-screen flex-col items-center justify-center gap-3 bg-bg px-6 text-center text-fg">
        <span className="text-hero-muted" aria-hidden="true">
          <WifiOff className="size-10" strokeWidth={1.8} />
        </span>
        <h1 className="text-lg font-semibold">
          {offline ? "الصفحة دي محتاجة نت أول مرة" : "الصفحة دي مش عايزة تفتح"}
        </h1>
        <p className="max-w-md text-sm text-muted">
          {offline
            ? "افتح الشبكة وجرّب تاني. دفترك اللي على الجهاز زي ما هو."
            : "جرّب تحديث الصفحة. لو فضلت واقفة، افتح التطبيق تاني بعد شوية نت."}
        </p>
        <div className="mt-2 flex items-center gap-3">
          <button
            type="button"
            onClick={() => window.location.reload()}
            className="rounded-full bg-primary px-4 py-2 text-sm font-medium text-primary-fg"
          >
            جرّب تاني
          </button>
          <a href="/" className="rounded-full bg-bg-warm px-4 py-2 text-sm font-medium text-fg">
            رجّعني للملخص
          </a>
        </div>
      </main>
    );
  }

  return (
    <main
      className={
        "flex min-h-screen flex-col items-center justify-center gap-3 px-6 text-center " +
        "bg-zinc-50 text-zinc-900 dark:bg-zinc-950 dark:text-zinc-50"
      }
    >
      <span className="text-red-500" aria-hidden="true">
        <TriangleAlert className="size-10" strokeWidth={2} />
      </span>
      <h1 className="text-lg font-semibold">Something went wrong</h1>
      <p className="max-w-md text-sm break-words text-zinc-500 dark:text-zinc-400">
        {message || "An unexpected error occurred. Try reloading the page."}
      </p>
    </main>
  );
}
