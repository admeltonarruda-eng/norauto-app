import { cn } from "@/lib/utils";

/** Identidade da Nora: monograma "N" com uma engrenagem estilizada (manutenção). */
export function NoraAvatar({ className }: { className?: string }) {
  return (
    <span className={cn("inline-flex items-center justify-center rounded-full bg-primary/10 text-primary ring-1 ring-primary/30", className)} aria-hidden>
      <svg viewBox="0 0 32 32" className="h-3/5 w-3/5" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round" strokeLinejoin="round">
        <path d="M9 23V9l14 14V9" />
        <circle cx="25" cy="7" r="2.2" strokeWidth="1.6" />
      </svg>
    </span>
  );
}
