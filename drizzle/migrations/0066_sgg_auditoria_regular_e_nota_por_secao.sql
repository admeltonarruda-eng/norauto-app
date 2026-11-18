ALTER TABLE public.sgg_auditoria_respostas DROP CONSTRAINT IF EXISTS sgg_auditoria_respostas_resultado_check;
ALTER TABLE public.sgg_auditoria_respostas ADD CONSTRAINT sgg_auditoria_respostas_resultado_check
  CHECK (resultado = ANY (ARRAY['conforme'::text, 'parcial'::text, 'nao_conforme'::text, 'na'::text]));
ALTER TABLE public.sgg_auditorias ADD COLUMN IF NOT EXISTS metodo_nota text NOT NULL DEFAULT 'itens';
ALTER TABLE public.sgg_auditorias DROP CONSTRAINT IF EXISTS sgg_auditorias_metodo_nota_check;
ALTER TABLE public.sgg_auditorias ADD CONSTRAINT sgg_auditorias_metodo_nota_check CHECK (metodo_nota IN ('itens', 'secoes'));
COMMENT ON COLUMN public.sgg_auditorias.metodo_nota IS 'itens = peso dos itens; secoes = média das notas de cada seção (categoria). Regular (parcial) vale 70% do item.';