import { useEffect, useState } from "react";
import "./App.css";
import { checkRclone, downloadRclone, DownloadProgress } from "./rclone";

type AppState = "initializing" | "downloading" | "ready" | "error";

function App() {
  const [appState, setAppState] = useState<AppState>("initializing");
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    initializeApp();
  }, []);

  const initializeApp = async () => {
    setAppState("initializing");
    setError(null);

    try {
      const status = await checkRclone();

      if (status.installed) {
        setAppState("ready");
        return;
      }

      // Auto-download if not installed
      setAppState("downloading");
      const newStatus = await downloadRclone((progress) => {
        setDownloadProgress(progress);
      });

      if (newStatus.installed) {
        setAppState("ready");
      } else {
        setError("Installation failed");
        setAppState("error");
      }
    } catch (err) {
      setError(String(err));
      setAppState("error");
    }
  };

  if (appState === "initializing") {
    return (
      <main className="container">
        <div className="setup-container">
          <div className="spinner" />
          <p className="setup-text">Preparing...</p>
        </div>
      </main>
    );
  }

  if (appState === "downloading") {
    const percentage = downloadProgress?.percentage ?? 0;

    return (
      <main className="container">
        <div className="setup-container">
          <div className="progress-ring">
            <svg viewBox="0 0 100 100">
              <circle className="progress-ring-bg" cx="50" cy="50" r="45" />
              <circle
                className="progress-ring-fill"
                cx="50"
                cy="50"
                r="45"
                strokeDasharray={`${percentage * 2.827} 282.7`}
              />
            </svg>
            <span className="progress-percentage">{Math.round(percentage)}%</span>
          </div>
          <p className="setup-text">Setting up...</p>
        </div>
      </main>
    );
  }

  if (appState === "error") {
    return (
      <main className="container">
        <div className="setup-container">
          <p className="error-text">Something went wrong</p>
          <p className="error-detail">{error}</p>
          <button className="retry-button" onClick={initializeApp}>
            Try Again
          </button>
        </div>
      </main>
    );
  }

  // Ready state - your main app goes here
  return (
    <main className="container">
      <div className="home">
        <h1>gbatch</h1>
        <p className="subtitle">Ready to sync</p>
      </div>
    </main>
  );
}

export default App;
