import { createFileRoute } from "@tanstack/react-router";
import { TabPage } from "@/components/masroufi/tab-page";

export const Route = createFileRoute("/budget")({ component: TabPage });
