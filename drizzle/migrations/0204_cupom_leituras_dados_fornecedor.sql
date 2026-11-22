ALTER TABLE public.abastecimento_cupom_leituras
  ADD COLUMN fornecedor_nome text GENERATED ALWAYS AS (lido->>'posto') STORED,
  ADD COLUMN fornecedor_cnpj text GENERATED ALWAYS AS (nullif(regexp_replace(coalesce(lido->>'cnpj_posto',''), '\D', '', 'g'), '')) STORED,
  ADD COLUMN numero_cupom text GENERATED ALWAYS AS (lido->>'numero_cupom') STORED,
  ADD COLUMN chave_acesso text GENERATED ALWAYS AS (nullif(regexp_replace(coalesce(lido->>'chave_acesso',''), '\D', '', 'g'), '')) STORED,
  ADD COLUMN hora text GENERATED ALWAYS AS (lido->>'hora') STORED,
  ADD COLUMN forma_pagamento text GENERATED ALWAYS AS (lido->>'forma_pagamento') STORED,
  ADD COLUMN endereco_posto text GENERATED ALWAYS AS (lido->>'endereco') STORED,
  ADD COLUMN bomba text GENERATED ALWAYS AS (lido->>'bomba') STORED,
  ADD COLUMN frentista text GENERATED ALWAYS AS (lido->>'frentista') STORED;
CREATE INDEX abastecimento_cupom_leituras_cnpj_idx ON public.abastecimento_cupom_leituras (fornecedor_cnpj);
CREATE INDEX abastecimento_cupom_leituras_numero_idx ON public.abastecimento_cupom_leituras (fornecedor_cnpj, numero_cupom);