import { queryOptions } from '@tanstack/react-query';
import { carregarControladoria, consultarImportacao } from '@/lib/controladoria/controladoria.functions';
import type { ModuloControladoria } from '@/lib/controladoria/modelo';
export const painelOptions=(modulo:ModuloControladoria)=>queryOptions({queryKey:['controladoria',modulo],queryFn:()=>carregarControladoria({data:{modulo}}),staleTime:60000});
export const importacaoOptions=(id:string)=>queryOptions({queryKey:['controladoria-importacao',id],queryFn:()=>consultarImportacao({data:{id}}),staleTime:60000});
