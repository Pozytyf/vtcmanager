import { useCallback, useEffect, useRef, useState } from "react";
import { WifiOff, RefreshCw, Check } from "lucide-react";
import { Button } from "@/components/ui/button";
import { usePendingSync } from "@/hooks/useOfflineCache";
import { useToast } from "@/hooks/use-toast";

const OfflineIndicator = () => {
  const [isOffline, setIsOffline] = useState(!navigator.onLine);
  const [syncing, setSyncing] = useState(false);
  const { pendingCount, syncPendingChanges } = usePendingSync();
  const { toast } = useToast();

  const handleSync = useCallback(async () => {
    setSyncing(true);
    try {
      const result = await syncPendingChanges();
      if (result.synced > 0) {
        toast({
          title: "Synchronisation réussie",
          description: `${result.synced} modification(s) synchronisée(s)`,
        });
      }
      if (result.failed > 0) {
        toast({
          title: "Erreur de synchronisation",
          description: `${result.failed} modification(s) n'ont pas pu être envoyées. Elles restent en attente et seront renvoyées automatiquement.`,
          variant: "destructive",
        });
      }
    } catch {
      toast({
        title: "Erreur de synchronisation",
        description: "Les modifications restent en attente sur cet appareil.",
        variant: "destructive",
      });
    } finally {
      setSyncing(false);
    }
  }, [syncPendingChanges, toast]);

  // Keep the latest handler for the window listeners (avoids a stale closure).
  const handleSyncRef = useRef(handleSync);
  handleSyncRef.current = handleSync;

  useEffect(() => {
    const handleOnline = () => {
      setIsOffline(false);
      // Auto-sync when coming back online; the queue is read from storage, not from a stale count.
      handleSyncRef.current();
    };
    const handleOffline = () => setIsOffline(true);

    window.addEventListener("online", handleOnline);
    window.addEventListener("offline", handleOffline);

    return () => {
      window.removeEventListener("online", handleOnline);
      window.removeEventListener("offline", handleOffline);
    };
  }, []);

  // Also retry when the page opens (or the account changes) with pending changes.
  useEffect(() => {
    if (navigator.onLine && pendingCount > 0) handleSyncRef.current();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [syncPendingChanges]);

  if (!isOffline && pendingCount === 0) return null;

  return (
    <div className={`fixed bottom-4 left-4 z-50 flex items-center gap-2 rounded-lg px-4 py-2 shadow-lg ${
      isOffline ? 'bg-warning text-warning-foreground' : 'bg-accent text-accent-foreground'
    }`}>
      {isOffline ? (
        <>
          <WifiOff className="h-4 w-4" />
          <span className="text-sm font-medium">Mode hors-ligne</span>
          {pendingCount > 0 && (
            <span className="text-xs">({pendingCount} en attente)</span>
          )}
        </>
      ) : (
        <>
          {syncing ? (
            <RefreshCw className="h-4 w-4 animate-spin" />
          ) : (
            <Check className="h-4 w-4" />
          )}
          <span className="text-sm font-medium">{pendingCount} modification(s) en attente</span>
          <Button
            size="sm"
            variant="ghost"
            onClick={handleSync}
            disabled={syncing}
            className="h-6 px-2"
          >
            Synchroniser
          </Button>
        </>
      )}
    </div>
  );
};

export default OfflineIndicator;
