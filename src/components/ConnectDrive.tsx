import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { createGdriveRemote, RemoteInfo } from "@/rclone";

interface ConnectDriveProps {
  onConnected: (remote: RemoteInfo) => void;
}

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
    <Card className="w-full max-w-md">
      <CardHeader className="text-center">
        <CardTitle className="text-2xl">Connect Google Drive</CardTitle>
        <CardDescription>
          Sign in with your Google account to access your Drive files
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-col items-center gap-4">
        {error && (
          <p className="text-sm text-destructive text-center">{error}</p>
        )}
        <Button
          onClick={handleConnect}
          disabled={isConnecting}
          className="w-full"
          size="lg"
        >
          {isConnecting ? "Waiting for authentication..." : "Connect Google Drive"}
        </Button>
        {isConnecting && (
          <p className="text-sm text-muted-foreground text-center">
            Complete the sign-in in your browser
          </p>
        )}
      </CardContent>
    </Card>
  );
};