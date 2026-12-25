import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import App from "./App";
import { loadSession } from "./api";
import "./index.css";
import "./Contours.css";
import "./motion.css";

const root = createRoot(document.getElementById("root")!);
loadSession()
  .then((initial) => {
    root.render(
      <StrictMode>
        <App initial={initial} />
      </StrictMode>,
    );
  })
  .catch(() => {
    root.render(
      <main className="card" role="alert">
        <h1>Couldn’t reach UPSC Prep</h1>
        <p>Check your connection and try again.</p>
        <button className="primary" onClick={() => location.reload()}>
          Retry
        </button>
      </main>,
    );
  });
