import React, { useState } from 'react';
import { findStaffPhoto, getInitials } from '../lib/clinical';

interface ClinicianAvatarProps {
  name: string;
  src?: string;
  size?: 'sm' | 'md' | 'lg';
}

const SIZE_MAP = {
  sm: 'w-7 h-7 text-[11px]',
  md: 'w-9 h-9 text-xs',
  lg: 'w-12 h-12 text-sm',
};

export const ClinicianAvatar: React.FC<ClinicianAvatarProps> = ({ name, src, size = 'md' }) => {
  const [failed, setFailed] = useState(false);
  const resolvedSrc = src || findStaffPhoto(name);
  const sizeClass = SIZE_MAP[size];

  if (!resolvedSrc || failed) {
    return (
      <span
        className={`${sizeClass} rounded-full bg-slate-100 border border-slate-200 text-slate-700 font-semibold inline-flex items-center justify-center shrink-0 select-none`}
        title={name}
      >
        {getInitials(name)}
      </span>
    );
  }

  return (
    <img
      src={resolvedSrc}
      alt={name}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={`${sizeClass} rounded-full object-cover object-top border border-slate-200 bg-slate-100 shrink-0`}
    />
  );
};
