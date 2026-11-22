# Revisão de Preço por Litro
- Routes live under `/revisao-preco/*`; decision logic runs in TanStack server functions (this project's server boundary, not Edge Functions), the browser only displays results and the server always revalidates.
