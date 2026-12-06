import { useState } from 'react';

interface MemberAvatarProps {
  name: string;
  photoUrl?: string | null;
  size?: 'sm' | 'md' | 'lg';
}

export function MemberAvatar({ name, photoUrl, size = 'md' }: MemberAvatarProps) {
  const [imgError, setImgError] = useState(false);

  const initials = name
    .split(' ')
    .filter(Boolean)
    .slice(0, 2)
    .map((n) => n[0]?.toUpperCase() || '')
    .join('');

  const sizeClass =
    size === 'sm'
      ? 'h-8 w-8 text-xs'
      : size === 'lg'
        ? 'h-16 w-16 text-lg'
        : 'h-10 w-10 text-xs';

  const hasValidPhoto = Boolean(photoUrl && !imgError);

  if (hasValidPhoto) {
    return (
      <img
        src={photoUrl!}
        alt={`${name} profile portrait`}
        referrerPolicy="no-referrer"
        onError={() => setImgError(true)}
        className={`${sizeClass} rounded-lg object-cover border border-[#262830] shrink-0 bg-[#18191E]`}
      />
    );
  }

  return (
    <div
      aria-label={`${name} avatar`}
      className={`${sizeClass} rounded-lg border border-[#262830] bg-[#18191E] text-zinc-200 font-semibold flex items-center justify-center shrink-0 select-none tracking-tight`}
    >
      {initials || 'IC'}
    </div>
  );
}
