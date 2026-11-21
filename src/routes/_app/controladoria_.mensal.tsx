import { createFileRoute } from '@tanstack/react-router';
import { ControladoriaPagina, ControladoriaErro } from '@/components/controladoria/Painel';
import { painelOptions } from '@/components/controladoria/consultas';
import { buscaNotificacaoSchema } from '@/lib/controladoria/notificacoes';
export const Route = createFileRoute('/_app/controladoria_/mensal')({
 validateSearch: (input) => buscaNotificacaoSchema.parse(input),
 loader: ({context}) => context.queryClient.ensureQueryData(painelOptions('mensal')),
 component: Pagina,
 errorComponent: ControladoriaErro,
 head: () => ({meta:[
  {title:'Custo mensal por contrato | Controladoria Norauto'},
  {name:'description',content:'Custos mensais NRT e LOG por contrato, categorias, origem e revisão de planilhas.'},
  {property:'og:title',content:'Custo mensal por contrato | Controladoria Norauto'},
  {property:'og:description',content:'Custos mensais NRT e LOG por contrato, categorias, origem e revisão de planilhas.'},
  {property:'og:type',content:'website'},{name:'twitter:card',content:'summary'},
 ]}),
});
function Pagina() { return <ControladoriaPagina modulo="mensal"/>; }
