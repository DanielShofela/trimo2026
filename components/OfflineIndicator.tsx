import React from 'react';
import { WifiOff } from 'lucide-react';
import { useOnlineStatus } from '../src/hooks/useOnlineStatus';

interface OfflineIndicatorProps {
  t: any;
}

const OfflineIndicator: React.FC<OfflineIndicatorProps> = ({ t }) => {
  const isOnline = useOnlineStatus();

  if (isOnline) return null;

  return (
    <div className="fixed bottom-20 sm:bottom-4 left-4 z-40 max-w-[calc(100vw-2rem)] flex items-center gap-2 rounded-lg bg-amber-600 px-3 py-2 text-xs font-semibold text-white shadow-lg">
      <WifiOff size={14} className="shrink-0" />
      <span className="break-words">{t.offlineIndicatorText}</span>
    </div>
  );
};

export default OfflineIndicator;
