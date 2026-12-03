"use client";
import dynamic from "next/dynamic";
const App = dynamic(() => import("./TravelApp"), {
  ssr: false,
  loading: () => (
    <main style={{ padding: 35, fontFamily: "system-ui" }}>
      <h1>Bazaara Travel</h1>
      <p>Preparing your connected travel app…</p>
    </main>
  ),
});
export default function TravelClient(props: {
  mode: "flights" | "hotels" | "travel" | "booking";
  apiBase?: string;
}) {
  return <App {...props} />;
}
