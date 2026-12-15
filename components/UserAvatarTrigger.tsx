import React, { useState } from 'react';
import { getInitials } from '../src/domain/profileSettingsHelpers';

interface UserAvatarTriggerProps {
  displayName?: string | null;
  email?: string | null;
  photoURL?: string | null;
  size?: 'xs' | 'sm' | 'md' | 'lg';
  className?: string;
}

const SIZE_CLASSES: Record<NonNullable<UserAvatarTriggerProps['size']>, string> = {
  xs: 'w-7 h-7 text-[11px]',
  sm: 'w-8 h-8 text-xs',
  md: 'w-10 h-10 text-sm',
  lg: 'w-14 h-14 text-lg',
};

const UserAvatarBadge: React.FC<UserAvatarTriggerProps> = ({
  displayName,
  email,
  photoURL,
  size = 'sm',
  className = '',
}) => {
  const [imgFailed, setImgFailed] = useState(false);
  const initials = getInitials(displayName, email);
  const showImage = Boolean(photoURL) && !imgFailed;

  return (
    <span
      className={`inline-flex items-center justify-center rounded-full bg-blue-600 text-white font-bold select-none shrink-0 overflow-hidden ring-1 ring-slate-900/10 dark:ring-white/15 ${SIZE_CLASSES[size]} ${className}`}
      aria-hidden="true"
    >
      {showImage ? (
        <img
          src={photoURL!}
          alt=""
          onError={() => setImgFailed(true)}
          referrerPolicy="no-referrer"
          className="w-full h-full object-cover"
        />
      ) : (
        initials
      )}
    </span>
  );
};

export default UserAvatarBadge;
