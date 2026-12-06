import { useState } from 'react';
import { Ruler } from 'lucide-react';

interface ProductImageProps {
  src: string;
  alt: string;
  title: string;
  className?: string;
}

export function ProductImage({ src, alt, title, className = '' }: ProductImageProps) {
  const [failed, setFailed] = useState(false);

  if (failed) {
    return (
      <div
        className={`flex flex-col items-center justify-center bg-[#EEF0F4] text-[#5A6270] p-8 text-center ${className}`}
      >
        <Ruler className="w-8 h-8 mb-3 stroke-[1.5]" />
        <p className="text-sm font-medium text-[#111318]">{title}</p>
        <p className="text-xs text-[#7B8392] mt-1">Studio preview unavailable</p>
      </div>
    );
  }

  return (
    <img
      src={src}
      alt={alt}
      referrerPolicy="no-referrer"
      onError={() => setFailed(true)}
      className={className}
    />
  );
}
