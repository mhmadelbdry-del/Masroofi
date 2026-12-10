import { createFileRoute } from "@tanstack/react-router";
import { AppShell } from "@/components/masroufi/app-shell";
import { AuthGate, HouseholdGate } from "@/components/masroufi/auth-gate";
import { CategoryDetailView } from "@/components/masroufi/category-detail-view";

export const Route = createFileRoute("/category/$categoryId")({
  component: CategoryDetailPage,
});

function CategoryDetailPage() {
  const { categoryId } = Route.useParams();
  return (
    <AuthGate>
      <HouseholdGate>
        <AppShell>
          <CategoryDetailView categoryId={categoryId} />
        </AppShell>
      </HouseholdGate>
    </AuthGate>
  );
}
