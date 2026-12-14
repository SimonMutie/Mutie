import React from "react";
import ReactDOM from "react-dom/client";
import App from "./App";
import IntroOverlay from "./components/IntroOverlay";
import ErrorBoundary from "./components/ErrorBoundary";
import UpdateBanner from "./components/UpdateBanner";
import "./theme.css";
import { clearReloadMark, freshReload, isStaleBuildError, reloadForNewVersion } from "./staleBuild";

clearReloadMark();

// A file of the previous version that no longer exists (a new version went live): reload to the new one.
window.addEventListener("vite:preloadError", (e) => {
  if (reloadForNewVersion((e as Event & { payload?: unknown }).payload)) e.preventDefault();
});

ReactDOM.createRoot(document.getElementById("root")!).render(
  <React.StrictMode>
    <ErrorBoundary
      fallback={(error, retry) =>
        isStaleBuildError(error) && reloadForNewVersion(error) ? (
          <div style={{ height: "100vh", display: "grid", placeItems: "center", color: "#e8e6e0", background: "#0b1220", font: "14px system-ui, sans-serif" }}>A new version of The Lens is live. Loading it…</div>
        ) : (
        <div style={{ height: "100vh", display: "grid", placeItems: "center", color: "#e8e6e0", background: "#0b1220", font: "14px system-ui, sans-serif", padding: 24, textAlign: "center" }}>
          <div style={{ maxWidth: 560 }}>
            <div style={{ fontSize: 18, fontWeight: 700, marginBottom: 8 }}>Something went wrong loading The Lens</div>
            <pre style={{ opacity: 0.75, whiteSpace: "pre-wrap", textAlign: "left", marginBottom: 14 }}>{error.message}</pre>
            <button onClick={() => (isStaleBuildError(error) ? freshReload() : retry())} style={{ padding: "8px 18px", cursor: "pointer", marginRight: 8 }}>Try again</button>
            <button onClick={() => freshReload()} style={{ padding: "8px 18px", cursor: "pointer" }}>Reload</button>
          </div>
        </div>
      )
      }
    >
      <App />
    </ErrorBoundary>
    {/* Offers a reload when a new version goes live while the page is open. See UpdateBanner.tsx. */}
    <UpdateBanner />
    {/* The opening sequence, over the app while it loads. See IntroOverlay.tsx. */}
    <IntroOverlay />
  </React.StrictMode>
);
