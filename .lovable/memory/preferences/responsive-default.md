---
name: Auto-ajuste responsivo (mobile/tablet/PC)
description: Toda tela deve auto-ajustar layout, fontes e grids para celular, tablet e desktop por padrão
type: preference
---
Padrão obrigatório em todas as telas do app:

- **Padding**: `p-4 sm:p-6 lg:p-8` (nunca `p-8` fixo).
- **Grids KPI**: `grid-cols-2 sm:grid-cols-3 lg:grid-cols-5` (nunca `md:grid-cols-5` direto, quebra em tablet estreito).
- **Headers com filtros/widgets**: usar `grid-cols-[minmax(0,1fr)_auto]` no mobile e promover a `sm:flex sm:flex-wrap`. Sempre `min-w-0` em textos e `shrink-0` em ícones.
- **Valores monetários/numéricos longos**: `break-words` + escala `text-lg sm:text-xl lg:text-2xl` para não estourar card.
- **Selects/inputs**: `w-full sm:w-[280px] lg:w-[320px]` em vez de largura fixa.
- **Tabelas**: envolver em `overflow-x-auto`.
- **Sidebar** já é colapsável (shadcn Sidebar com `collapsible="icon"`) — manter.

**Why:** usuário acessa de celular, tablet e PC; informações não podem ser cortadas em nenhuma viewport.
**How to apply:** ao criar/editar qualquer rota, aplicar essas classes responsivas por padrão.
