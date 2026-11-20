# Identidade visual — Norauto Gestão

Regras obrigatórias para toda tela nova ou alterada. Os valores ficam só em `src/styles.css`; aqui ficam as regras de uso.

## 1. Cor de marca
- **Uma cor de marca:** azul Norauto (`--primary`, #25267A no tema claro; azul claro no escuro).
- Ela aparece, e só ela, em: menu lateral (fundo `--sidebar`, item ativo), botão primário, anel de foco (`--ring`), abas/chips/itens ativos (`aria-pressed`, `data-state=active`), links e o primeiro tom dos gráficos.
- Tons derivados: `primary-hover`, `primary-active`, `primary-subtle` (fundo de ícone/realce). Não criar outros azuis.
- Neutros: `background`, `card`, `muted`, `muted-foreground`, `border`, `accent` (hover neutro).
- Status, nunca decoração: `success` (ok/pago), `warning`/`attention` (atenção/vencendo), `destructive` (erro/atrasado/excluir), `info` (informativo).
- Proibido: cores do Tailwind (`bg-blue-500`, `text-white`…), hex no código, gradientes chamativos, brilhos.

## 2. Tipografia
- **Uma família:** Nunito Sans (títulos e texto). Pesos: 400 texto, 600 rótulos, 700 títulos.
- Escala: `text-4xs` 9 · `3xs` 10 · `2xs` 11 · `xs` 12 · `sm` 14 · `base` 16 · h3/h2/h1 fluidos.
- Um único `h1` por tela. Números em tabelas: alinhados à direita, `tabular-nums` (automático nas tabelas padrão).

## 3. Ícones
- **Um conjunto:** `lucide-react`. Tamanho `h-4 w-4` em botões/listas, `h-5 w-5` em cabeçalhos.
- Botão só com ícone precisa de `aria-label`. Lixeira = ação destrutiva (fica vermelha e pede `confirmar()`).

## 4. Layout de página interna
Use `PaginaInterna` (`src/components/PaginaInterna.tsx`):
```tsx
<PaginaInterna titulo="Abastecimento" descricao="Lançamentos e conferência" icone={Fuel}
  acoes={<Button>Novo lançamento</Button>}>
  …blocos em <Card>…
</PaginaInterna>
```
- Ordem: cabeçalho (título, descrição, até 1 botão primário + secundários `outline`/`ghost`) → filtros → indicadores → conteúdo.
- Espaço entre blocos `space-y-6`; dentro do cartão `p-4`/`p-6`; cantos `rounded-xl`; sombra `shadow-xs`.
- Largura máxima `max-w-screen-2xl`; celular em coluna única.

## 5. Componentes padrão
- Botões: `Button` (default = primário, `outline`/`secondary`/`ghost` = secundário, `destructive`).
- Campos: `Input`, `NativeSelect`, `Select`, `Textarea`. Janelas: `Dialog`/`AlertDialog`. Confirmação: `confirmar()`.
- Avisos: `toast` (sonner). Listas: `Table` padrão + `Paginacao` (50/pág). Estados: `Carregando`, `EstadoVazio`, `QueryErrorCard`.
- Clicáveis feitos à mão: `clicavel()`; seletores com `aria-pressed`.

## 6. Tema
- Claro, escuro e "igual ao sistema", salvo na conta. Toda cor via token — assim funciona nos dois temas.

## Componentes de dados (obrigatório em telas novas)
Use `@/components/dados`: `PageHeader`, `FilterBar`, `KpiCard`, `StatusPill` (lista fechada de tons: sucesso, atenção, perigo, info, andamento, pausa, neutro), `DataTable` (texto à esquerda, número à direita, ordenação, 50 por página, contagem, exportação do recorte visível), `ChartCard` e os estados `EmptyState`/`LoadingState`/`ErrorState`/`NoPermissionState`. Nada nessa pasta busca ou calcula dados.
Ações do template (`AcaoModulo` em `PaginaModulo.acoes`, `DataTable.acoesLinha`/`acoesLote`) declaram `modulo` + `acao`; sem permissão, editar/excluir somem e aprovar aparece com cadeado; o clique é conferido de novo na hora e destrutivas sempre confirmam.
