import { AppShell } from "@/components/masroufi/app-shell";
import { AuthGate, HouseholdGate } from "@/components/masroufi/auth-gate";

/**
 * The four tabs share one page component on purpose. React keeps an instance when
 * the element type stays the same, so moving between tabs updates the shell
 * instead of tearing it down and building it again in the middle of the swipe.
 * The shell reads the route itself and decides which of the four pages is showing.
 */
export function TabPage() {
  return (
    <AuthGate>
      <HouseholdGate>
        <AppShell>{null}</AppShell>
      </HouseholdGate>
    </AuthGate>
  );
}
