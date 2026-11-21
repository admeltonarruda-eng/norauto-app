import { createContext } from 'react';
import type { FormatoExport } from '@/lib/exportar-dados';

export type ExportEvent = { formato: FormatoExport; origem: string; titulo: string; quantidade: number };
/** Optional scoped observer; ordinary exports retain their existing data contract. */
export const ExportObserver = createContext<((event: ExportEvent) => Promise<void>) | null>(null);