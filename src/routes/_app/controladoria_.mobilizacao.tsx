import { createFileRoute } from '@tanstack/react-router';
import { ControladoriaPagina, ControladoriaErro } from '@/components/controladoria/Painel';
import { painelOptions } from '@/components/controladoria/consultas';
import { buscaNotificacaoSchema } from '@/lib/controladoria/notificacoes';
export const Route = createFileRoute('/_app/controladoria_/mobilizacao')({
 validateSearch: (input) => buscaNotificacaoSchema.parse(input),
 loader: ({context}) => context.queryClient.ensureQueryData(painelOptions('mobilizacao')),
 component: Pagina,
 errorComponent: ControladoriaErro,
 head: () => ({meta:[
  {title:'Mobilização contratual | Controladoria Norauto'},
  {name:'description',content:'Custos de mobilização NRT e LOG, patrimônio, documentação e projeções por contrato.'},
  {property:'og:title',content:'Mobilização contratual | Controladoria Norauto'},
  {property:'og:description',content:'Custos de mobilização NRT e LOG, patrimônio, documentação e projeções por contrato.'},
  {property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},
 ]}),
});
function Pagina() { return <ControladoriaPagina modulo="mobilizacao"/>; }
