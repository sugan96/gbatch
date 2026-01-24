import { useEffect, useState } from "react";
import { checkRclone, downloadRclone, DownloadProgress, listRemotes, deleteRemote, RemoteInfo } from "./rclone";
import { ConnectDrive } from "./components/ConnectDrive";
import { FileBrowser } from "./components/FileBrowser";
import { Button } from "./components/ui/button";

type AppState = "initializing" | "downloading" | "connect" | "browsing" | "error";

const App = () => {
  const [appState, setAppState] = useState<AppState>("initializing");
  const [downloadProgress, setDownloadProgress] = useState<DownloadProgress | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [connectedRemote, setConnectedRemote] = useState<string | null>(null);

  useEffect(() => {
    initializeApp();
  }, []);

  const initializeApp = async () => {
    setAppState("initializing");
    setError(null);

    try {
      const status = await checkRclone();

      if (!status.installed) {
        setAppState("downloading");
        const newStatus = await downloadRclone((progress) => {
          setDownloadProgress(progress);
        });

        if (!newStatus.installed) {
          setError("Installation failed");
          setAppState("error");
          return;
        }
      }

      const remotes = await listRemotes();
      const gdriveRemote = remotes.find((r) => r.startsWith("gdrive"));

      if (gdriveRemote) {
        setConnectedRemote(gdriveRemote);
        setAppState("browsing");
      } else {
        setAppState("connect");
      }
    } catch (err) {
      setError(String(err));
      setAppState("error");
    }
  };

  const handleConnected = (remote: RemoteInfo) => {
    setConnectedRemote(remote.name);
    setAppState("browsing");
  };

  const handleDisconnect = async () => {
    if (!connectedRemote) return;

    try {
      await deleteRemote(connectedRemote);
      setConnectedRemote(null);
      setAppState("connect");
    } catch (err) {
      setError(String(err));
    }
  };

  if (appState === "initializing") {
    return (
      <main className="flex items-center justify-center min-h-screen p-8">
        <div className="flex flex-col items-center gap-6">
          <div className="w-12 h-12 border-3 border-muted border-t-primary rounded-full animate-spin" />
          <p className="text-lg font-medium text-muted-foreground">Preparing...</p>
        </div>
      </main>
    );
  }

  if (appState === "downloading") {
    const percentage = downloadProgress?.percentage ?? 0;
    const circumference = 2 * Math.PI * 45;
    const offset = circumference - (percentage / 100) * circumference;

    return (
      <main className="flex items-center justify-center min-h-screen p-8">
        <div className="flex flex-col items-center gap-6">
          <div className="relative w-32 h-32">
            <svg viewBox="0 0 100 100" className="-rotate-90 w-full h-full">
              <circle
                cx="50"
                cy="50"
                r="45"
                fill="none"
                stroke="currentColor"
                strokeWidth="6"
                className="text-muted"
              />
              <circle
                cx="50"
                cy="50"
                r="45"
                fill="none"
                stroke="currentColor"
                strokeWidth="6"
                strokeLinecap="round"
                className="text-primary transition-all duration-100"
                strokeDasharray={circumference}
                strokeDashoffset={offset}
              />
            </svg>
            <span className="absolute inset-0 flex items-center justify-center text-2xl font-semibold">
              {Math.round(percentage)}%
            </span>
          </div>
          <p className="text-lg font-medium text-muted-foreground">Setting up...</p>
        </div>
      </main>
    );
  }

  if (appState === "error") {
    return (
      <main className="flex items-center justify-center min-h-screen p-8">
        <div className="flex flex-col items-center gap-4 text-center">
          <p className="text-xl font-semibold">Something went wrong</p>
          <p className="text-sm text-muted-foreground max-w-xs">{error}</p>
          <Button onClick={initializeApp} className="mt-2">
            Try Again
          </Button>
        </div>
      </main>
    );
  }

  if (appState === "connect") {
    return (
      <main className="flex items-center justify-center min-h-screen p-8">
        <ConnectDrive onConnected={handleConnected} />
      </main>
    );
  }

  if (appState === "browsing" && connectedRemote) {
    return (
      <main className="flex items-center justify-center min-h-screen p-4">
        <FileBrowser remoteName={connectedRemote} onDisconnect={handleDisconnect} />
      </main>
    );
  }

  return null;
};

export default App;