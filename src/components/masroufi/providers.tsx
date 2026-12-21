import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { Toaster } from "sonner";
import type { ReactNode } from "react";
import { StartupProvider } from "./startup-loading";
import { ThemeProvider } from "./theme";

const queryClient = new QueryClient({
  defaultOptions: {
    // Every tab is mounted, so its data is already in hand before he opens it. A
    // longer stale window keeps a tab switch from starting a refetch that blanks the
    // page it is switching to; mutations still invalidate what they touch, and the
    // background revalidation refreshes the rest.
    queries: { staleTime: 60000, gcTime: 30 * 60000, refetchOnWindowFocus: false },
  },
});

export function AppProviders({ children }: { children: ReactNode }) {
  return (
    <QueryClientProvider client={queryClient}>
      <StartupProvider><ThemeProvider>{children}</ThemeProvider></StartupProvider>
      <Toaster
        dir="rtl"
        position="top-center"
        toastOptions={{
          className: "font-sans",
        }}
      />
    </QueryClientProvider>
  );
}
