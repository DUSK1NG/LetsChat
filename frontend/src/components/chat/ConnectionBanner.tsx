import { useEffect, useRef, useState } from 'react';
import { CheckCircle2, Loader2, WifiOff } from 'lucide-react';

import type { BridgeState } from '../../bridge/types';
import { cn } from '../../lib/cn';
import { presenceExitMs } from '../../lib/motion';
import { usePresence } from '../../lib/presence';
import { Button } from '../ui/button';

type ConnectionBannerProps = { connection: BridgeState['connection']; onReconnect?: () => void };

/**
 * Thin strip under the chat header (spec §4): reconnecting/disconnected in the warning
 * colour with a 重新连接 action; after recovery it says so briefly and disappears.
 */
export function ConnectionBanner({ connection, onReconnect }: ConnectionBannerProps) {
  const previous = useRef(connection.phase);
  const [recovered, setRecovered] = useState(false);

  useEffect(() => {
    const before = previous.current;
    previous.current = connection.phase;
    if (connection.phase === 'connected' && (before === 'reconnecting' || before === 'connecting')) {
      setRecovered(true);
      const timer = window.setTimeout(() => setRecovered(false), 2400);
      return () => window.clearTimeout(timer);
    }
    if (connection.phase !== 'connected') setRecovered(false);
    return undefined;
  }, [connection.phase]);

  const busy = connection.phase === 'reconnecting' || connection.phase === 'connecting';
  const down = connection.phase === 'error' || connection.phase === 'idle';
  const visible = busy || down || recovered;
  const attempt = connection.reconnectAttempt;
  const presence = usePresence(visible, presenceExitMs(0.2));

  return (
    <>
      {presence.mounted && (
        <div role="status" aria-live="polite" data-testid="connection-banner" data-state={presence.phase}
          aria-hidden={presence.phase === 'closing' || undefined}
          className={cn('connection-banner flex h-8 shrink-0 items-center gap-2 px-4 text-small',
            recovered ? 'bg-sidebar text-online' : 'bg-sidebar text-warning')}>
          {recovered ? <CheckCircle2 size={16} aria-hidden="true" />
            : busy ? <Loader2 size={16} aria-hidden="true" className="animate-[spin_0.8s_linear_infinite]" />
              : <WifiOff size={16} aria-hidden="true" />}
          <span className="min-w-0 flex-1 truncate">
            {recovered ? '已重新连接' : `${connection.statusText}${busy && attempt ? ` · 第 ${attempt} 次重连` : ''}`}
          </span>
          {down && onReconnect && <Button variant="ghost" size="sm" className="h-6 text-warning hover:text-warning" onClick={onReconnect}>重新连接</Button>}
        </div>
      )}
    </>
  );
}
