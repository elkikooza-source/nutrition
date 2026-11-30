import React from 'react';

interface BrandMarkProps {
  size?: number;
  className?: string;
}

export const BrandMark: React.FC<BrandMarkProps> = ({
  size = 28,
  className = '',
}) => {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 32 32"
      fill="none"
      xmlns="http://www.w3.org/2000/svg"
      className={className}
      aria-hidden="true"
    >
      <rect
        x="2"
        y="2"
        width="28"
        height="28"
        rx="9"
        fill="#1B211A"
        stroke="#B6F28B"
        strokeOpacity="0.35"
        strokeWidth="1.5"
      />
      <path
        d="M9.5 12V10.5C9.5 9.67157 10.1716 9 11 9H12.5"
        stroke="#B6F28B"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M22.5 12V10.5C22.5 9.67157 21.8284 9 21 9H19.5"
        stroke="#B6F28B"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M9.5 20V21.5C9.5 22.3284 10.1716 23 11 23H12.5"
        stroke="#B6F28B"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M22.5 20V21.5C22.5 22.3284 21.8284 23 21 23H19.5"
        stroke="#B6F28B"
        strokeWidth="2"
        strokeLinecap="round"
      />
      <path
        d="M16 11.5C13.2 12.2 12 14.5 12 17C12 19.2 13.7 20.5 16 20.5C18.3 20.5 20 19.2 20 17C20 14.5 18.8 12.2 16 11.5Z"
        fill="#B6F28B"
      />
      <path
        d="M16 14V20"
        stroke="#101210"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
};
