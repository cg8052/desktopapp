import { createFileRoute } from "@tanstack/react-router";
import { GachaApp } from "@/components/gacha/app";

export const Route = createFileRoute("/")({ component: Home });

function Home() {
  return <GachaApp />;
}
