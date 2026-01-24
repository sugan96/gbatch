import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createGdriveRemote, RemoteInfo } from "@/rclone";
import { Loader2, AlertCircle, ExternalLink } from "lucide-react";

interface ConnectDriveProps {
  onConnected: (remote: RemoteInfo) => void;
}

// Google Drive colored icon
const GoogleDriveIcon = ({ className }: { className?: string }) => (
  <svg className={className} viewBox="0 0 87.3 78" xmlns="http://www.w3.org/2000/svg">
    <path d="m6.6 66.85 3.85 6.65c.8 1.4 1.95 2.5 3.3 3.3l13.75-23.8h-27.5c0 1.55.4 3.1 1.2 4.5z" fill="#0066da"/>
    <path d="m43.65 25-13.75-23.8c-1.35.8-2.5 1.9-3.3 3.3l-25.4 44a9.06 9.06 0 0 0 -1.2 4.5h27.5z" fill="#00ac47"/>
    <path d="m73.55 76.8c1.35-.8 2.5-1.9 3.3-3.3l1.6-2.75 7.65-13.25c.8-1.4 1.2-2.95 1.2-4.5h-27.502l5.852 11.5z" fill="#ea4335"/>
    <path d="m43.65 25 13.75-23.8c-1.35-.8-2.9-1.2-4.5-1.2h-18.5c-1.6 0-3.15.45-4.5 1.2z" fill="#00832d"/>
    <path d="m59.8 53h-32.3l-13.75 23.8c1.35.8 2.9 1.2 4.5 1.2h50.8c1.6 0 3.15-.45 4.5-1.2z" fill="#2684fc"/>
    <path d="m73.4 26.5-12.7-22c-.8-1.4-1.95-2.5-3.3-3.3l-13.75 23.8 16.15 28h27.45c0-1.55-.4-3.1-1.2-4.5z" fill="#ffba00"/>
  </svg>
);

export const ConnectDrive = ({ onConnected }: ConnectDriveProps) => {
  const [isConnecting, setIsConnecting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleConnect = async () => {
    setIsConnecting(true);
    setError(null);

    try {
      const remoteName = `gdrive-${Date.now()}`;
      const remote = await createGdriveRemote(remoteName);
      onConnected(remote);
    } catch (err) {
      setError(String(err));
      setIsConnecting(false);
    }
  };

  return (
    <Card className="w-full max-w-md border-muted/50 shadow-lg">
      <CardHeader className="text-center pb-2">
        <div className="mx-auto w-16 h-16 rounded-2xl bg-muted/50 flex items-center justify-center mb-4">
          <GoogleDriveIcon className="w-10 h-10" />
        </div>
        <CardTitle className="text-2xl font-bold">Connect Google Drive</CardTitle>
        <CardDescription className="text-base mt-2">
          Sign in with your Google account to access and download your Drive files
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-center gap-4 pt-4">
        {error && (
          <div className="w-full flex items-start gap-2 p-3 rounded-lg bg-destructive/10 text-destructive text-sm">
            <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" />
            <span>{error}</span>
          </div>
        )}
        <Button
          onClick={handleConnect}
          disabled={isConnecting}
          className="w-full h-12 text-base font-medium"
          size="lg"
        >
          {isConnecting ? (
            <>
              <Loader2 className="w-5 h-5 mr-2 animate-spin" />
              Waiting for authentication...
            </>
          ) : (
            <>
              <GoogleDriveIcon className="w-5 h-5 mr-2" />
              Connect Google Drive
            </>
          )}
        </Button>
        {isConnecting && (
          <div className="flex items-center gap-2 text-sm text-muted-foreground">
            <ExternalLink className="w-4 h-4" />
            Complete the sign-in in your browser
          </div>
        )}
        <p className="text-xs text-muted-foreground text-center mt-2">
          Your data stays on your device. We never store your files on our servers.
        </p>
      </CardContent>
    </Card>
  );
};