import React from 'react';

interface ButtonProps extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: 'primary' | 'secondary';
  children: React.ReactNode;
}

/**
 * Reusable button component with premium gold primary styling and dark secondary styling.
 * Uses Tailwind utility classes; variant controls colors.
 */
export const Button: React.FC<ButtonProps> = ({variant = 'secondary', className = '', children, ...rest}) => {
  const baseClasses =
    'inline-flex items-center justify-center rounded-md px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 disabled:opacity-50 disabled:pointer-events-none';

  const variantClasses =
    variant === 'primary'
      ? 'bg-[#D4AF37] text-[#0A0A0A] hover:bg-[#BFA44E] focus-visible:ring-[#D4AF37]'
      : 'bg-[#1C1C1C] text-[#E5E5E5] hover:bg-[#0B0B0B] focus-visible:ring-[#C9AD82]';

  return (
    <button className={`${baseClasses} ${variantClasses} ${className}`} {...rest}>
      {children}
    </button>
  );
};
