import React from 'react';
import logoDark from '../../assets/nina-plast-logo-dark.png';
import logoWhite from '../../assets/nina-plast-logo-white.png';

interface NinaBrandLogoProps {
  variant?: 'dark' | 'white';
  className?: string;
  alt?: string;
}

export const NinaBrandLogo: React.FC<NinaBrandLogoProps> = ({
  variant = 'dark',
  className = 'h-8 w-auto object-contain',
  alt = 'NINA PLAST LTD'
}) => {
  const src = variant === 'white' ? logoWhite : logoDark;

  return (
    <img
      src={src}
      alt={alt}
      className={`select-none ${className}`}
      draggable={false}
    />
  );
};
