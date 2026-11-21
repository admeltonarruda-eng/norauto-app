import { createFileRoute } from '@tanstack/react-router';
import { ControladoriaPagina, ControladoriaErro } from '@/components/controladoria/Painel';
import { painelOptions } from '@/components/controladoria/consultas';
import { buscaNotificacaoSchema } from '@/lib/controladoria/notificacoes';
export const Route = createFileRoute('/_app/controladoria_/dre')({
 validateSearch: (input) => buscaNotificacaoSchema.parse(input),
 loader: ({context}) => context.queryClient.ensureQueryData(painelOptions('dre')),
 component: Pagina,
 errorComponent: ControladoriaErro,
 head: () => ({meta:[
  {title:'DRE por contrato | Controladoria Norauto'},
  {name:'description',content:'DRE gerencial 2026 por contrato, previsto versus realizado e dados de origem.'},
  {property:'og:title',content:'DRE por contrato | Controladoria Norauto'},
  {property:'og:description',content:'DRE gerencial 2026 por contrato, previsto versus realizado e dados de origem.'},
  {property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},
 ]}),
});
function Pagina() { return <ControladoriaPagina modulo="dre"/>; }
