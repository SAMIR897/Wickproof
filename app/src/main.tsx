import { Suspense, lazy } from "react";
import { createRoot } from "react-dom/client";
import { useRoute } from "./lib/router";
import Landing from "./landing/Landing";
import "./styles.css";

// separate downloads, so the landing page stays small
const Trade = lazy(() => import("./trade/Trade"));
const Docs = lazy(() => import("./docs/Docs"));

function App() {
  const path = useRoute();
  return <Suspense>{path.startsWith("/trade") ? <Trade /> : path.startsWith("/docs") ? <Docs /> : <Landing />}</Suspense>;
}

createRoot(document.getElementById("root")!).render(<App />);
