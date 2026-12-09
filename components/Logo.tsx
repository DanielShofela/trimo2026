import React from 'react';

interface LogoProps {
  className?: string;
}

const Logo: React.FC<LogoProps> = ({ className }) => (
  <svg
    viewBox="0 0 135 40"
    xmlns="http://www.w3.org/2000/svg"
    className={className}
    aria-hidden="true"
  >
    <g>
        <path d="M0 26 H25" stroke="currentColor" strokeWidth="4" fill="none" />
        <path d="M0 36 H30" stroke="currentColor" strokeWidth="4" fill="none" />
        <path d="M0 16 H15 C 20 16, 20 8, 25 8 L 28 8 M 28 8 L 24 4 M 28 8 L 32 4" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" fill="none"/>
        <text x="42" y="30" fontFamily="Inter, sans-serif" fontSize="24" fontWeight="bold" fill="currentColor">Trimo</text>
    </g>
  </svg>
);

export default Logo;
