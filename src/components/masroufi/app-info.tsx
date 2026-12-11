import { useEffect, useState } from "react";
import { APP_CREDIT, APP_EMAIL } from "@/lib/app-version";
import { readAppVersion } from "@/lib/masroufi/app-version";

export function AppInfo() {
  const [version, setVersion] = useState<string>("");
  useEffect(() => {
    let alive = true;
    void readAppVersion().then((value) => {
      if (alive) setVersion(value.label);
    });
    return () => {
      alive = false;
    };
  }, []);
  return (
    <footer className="space-y-1 pt-2 pb-4 text-center text-xs text-muted" aria-label="معلومات التطبيق">
      <p>
        الإصدار{" "}
        <span dir="ltr" className="num">
          {version || "…"}
        </span>
      </p>
      <p dir="ltr">{APP_CREDIT}</p>
      <p>
        <a
          href={`mailto:${APP_EMAIL}`}
          dir="ltr"
          className="num inline-flex min-h-9 items-center rounded-md px-2 text-primary underline underline-offset-2"
        >
          {APP_EMAIL}
        </a>
      </p>
    </footer>
  );
}
