/** Biblioteca única de componentes de dados — regras em design.md. Só exibição: nada aqui busca ou calcula dados. */
export { KpiCard } from "./KpiCard";
export { StatusPill, type TomStatus } from "./StatusPill";
export { DataTable, type Coluna } from "./DataTable";
export { FilterBar } from "./FilterBar";
export { EmptyState, LoadingState, ErrorState, NoPermissionState, EstadoDados } from "./Estados";
export { PageHeader } from "./PageHeader";
export { ChartCard } from "./ChartCard";
export { PaginaModulo, PainelDetalhe } from "./PaginaModulo";
export { BotaoAcao, GrupoAcoes, useAcoesPermitidas, type AcaoModulo } from "./Acoes";
export { CabecalhoModulo } from "./CabecalhoModulo";
export { PainelLateralContent, FaixaKpis } from "./PainelLateral";
export { VisoesSalvas } from "./VisoesSalvas";
