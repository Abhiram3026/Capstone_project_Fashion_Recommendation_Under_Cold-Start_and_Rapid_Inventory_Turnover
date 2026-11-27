import React, { useEffect, useState } from 'react';
import { resolveFashionImageUrl } from '../utils/imageResolver';

interface SafeImageProps {
  src: string;
  alt: string;
  className?: string;
  containerClassName?: string;
  fallbackText?: string;
}

export const SafeImage: React.FC<SafeImageProps> = ({
  src,
  alt,
  className = 'w-full h-full object-cover',
  containerClassName = '',
  fallbackText = 'Product image unavailable',
}) => {
  const resolvedSrc = resolveFashionImageUrl(src);
  const [currentSrc, setCurrentSrc] = useState<string>(resolvedSrc);
  const [isLoading, setIsLoading] = useState<boolean>(true);
  const [hasError, setHasError] = useState<boolean>(!resolvedSrc);

  useEffect(() => {
    setCurrentSrc(resolvedSrc);
    setIsLoading(Boolean(resolvedSrc));
    setHasError(!resolvedSrc);
  }, [resolvedSrc]);

  const handleError = () => {
    setIsLoading(false);
    setHasError(true);
  };

  return (
    <div className={`relative w-full h-full overflow-hidden bg-[#1C1C1C] ${containerClassName}`}>
      {hasError && (
        <div className="absolute inset-0 flex items-center justify-center px-4 text-center text-xs text-[#8A8A8A]">
          {fallbackText || 'Product image unavailable'}
        </div>
      )}
      {isLoading && (
        <div className="absolute inset-0 bg-[#1C1C1C] animate-pulse flex items-center justify-center">
          <div className="w-6 h-6 rounded-full border-2 border-[#303030] border-t-[#C9AD82] animate-spin" />
        </div>
      )}
      {!hasError && currentSrc && (
        <img
          src={currentSrc}
          alt={alt}
          referrerPolicy="no-referrer"
          onLoad={() => setIsLoading(false)}
          onError={handleError}
          className={`${className} transition-opacity duration-500 ${
            isLoading ? 'opacity-0' : 'opacity-100'
          }`}
          loading="lazy"
        />
      )}
    </div>
  );
};
