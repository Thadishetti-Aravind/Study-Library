import { BookOpen } from 'lucide-react';

interface BrandMarkProps {
  compact?: boolean;
}

export function BrandMark({ compact = false }: BrandMarkProps) {
  return (
    <span className="inline-flex items-center gap-2.5 whitespace-nowrap shrink-0">
      <span
        className="inline-flex h-8 w-8 items-center justify-center rounded-lg bg-blue-700 text-white shrink-0"
        aria-hidden="true"
      >
        <BookOpen className="h-4.5 w-4.5" strokeWidth={2.2} />
      </span>
      {!compact && (
        <span className="font-[family-name:var(--font-display)] text-[17px] font-bold tracking-tight text-slate-900">
          Study Library
        </span>
      )}
    </span>
  );
}
