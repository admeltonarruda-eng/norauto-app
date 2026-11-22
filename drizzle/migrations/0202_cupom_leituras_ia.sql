CREATE TABLE public.abastecimento_cupom_leituras (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  abastecimento_id uuid NOT NULL UNIQUE REFERENCES public.frota_abastecimentos(id) ON DELETE CASCADE,
  foto_path text NOT NULL,
  status text NOT NULL CHECK (status IN ('confere','divergente','ilegivel','erro','sem_leitura')),
  divergencias integer NOT NULL DEFAULT 0,
  lido jsonb, comparacao jsonb, observacoes text[],
  lido_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.abastecimento_cupom_leituras TO authenticated;
GRANT ALL ON public.abastecimento_cupom_leituras TO service_role;
ALTER TABLE public.abastecimento_cupom_leituras ENABLE ROW LEVEL SECURITY;
CREATE POLICY "ver leituras de cupom" ON public.abastecimento_cupom_leituras FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.frota_abastecimentos a WHERE a.id = abastecimento_id AND public.filial_visivel(auth.uid(), a.filial_id)));

CREATE TABLE public.robo_pausas (
  nome text PRIMARY KEY, motivo text NOT NULL, pausado_em timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT ON public.robo_pausas TO authenticated;
GRANT ALL ON public.robo_pausas TO service_role;
ALTER TABLE public.robo_pausas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "admin ve pausas" ON public.robo_pausas FOR SELECT TO authenticated USING (public.has_role(auth.uid(), 'admin'));

ALTER TABLE public.abastecimento_alertas DROP CONSTRAINT abastecimento_alertas_tipo_check;
ALTER TABLE public.abastecimento_alertas ADD CONSTRAINT abastecimento_alertas_tipo_check CHECK (tipo = ANY (ARRAY['duplicidade','valor','litros','km','preco','data','placa']));