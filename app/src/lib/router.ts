import { useEffect, useState } from "react";

// A tiny router: "/" is the landing page, "/trade" is the app, "/docs" the documentation. No library needed.
export function navigate(to: string) {
  if (to === location.pathname + location.search) return;
  history.pushState(null, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
  window.scrollTo({ top: 0, behavior: "instant" });
}

export function useRoute() {
  const [path, setPath] = useState(location.pathname);
  useEffect(() => {
    const update = () => setPath(location.pathname);
    window.addEventListener("popstate", update);
    return () => window.removeEventListener("popstate", update);
  }, []);
  return path;
}

/** onClick for <a> tags: change page without reloading (cmd/ctrl-click still opens a tab). */
export function link(e: React.MouseEvent, to: string) {
  if (e.metaKey || e.ctrlKey) return;
  e.preventDefault();
  navigate(to);
}
