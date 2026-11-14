CREATE TABLE public.manut_preventivas_agendadas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id uuid NOT NULL REFERENCES public.manut_veiculos(id) ON DELETE CASCADE,
  os_origem_id uuid NOT NULL UNIQUE REFERENCES public.manut_os(id) ON DELETE CASCADE,
  planos text[] NOT NULL,
  proximas jsonb NOT NULL,
  proximo_km integer,
  proxima_data date,
  itens jsonb NOT NULL DEFAULT '[]'::jsonb,
  fornecedor text,
  fornecedor_telefone text,
  status text NOT NULL DEFAULT 'agendada' CHECK (status IN ('agendada', 'aberta', 'realizada', 'substituida')),
  os_gerada_id uuid REFERENCES public.manut_os(id) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
COMMENT ON TABLE public.manut_preventivas_agendadas IS 'Próxima preventiva gravada na conclusão de uma O.S. preventiva, com cópia dos itens dela; escrita só por trigger.';
CREATE INDEX manut_preventivas_agendadas_veiculo_idx ON public.manut_preventivas_agendadas (veiculo_id, status);

GRANT SELECT ON public.manut_preventivas_agendadas TO authenticated;
GRANT ALL ON public.manut_preventivas_agendadas TO service_role;
ALTER TABLE public.manut_preventivas_agendadas ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_preventivas_agendadas_ver ON public.manut_preventivas_agendadas
  FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = manut_preventivas_agendadas.veiculo_id));

CREATE OR REPLACE FUNCTION public.manut_preventiva_agendar()
RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE
  codigos text[];
BEGIN
  IF TG_OP = 'INSERT' THEN
    -- Nova O.S. preventiva com plano agendado: o agendamento passa a "aberta" (vinculado à nova O.S.).
    IF NEW.tipo = 'preventiva' AND coalesce(array_length(NEW.planos, 1), 0) > 0 THEN
      UPDATE manut_preventivas_agendadas SET status = 'aberta', os_gerada_id = NEW.id, updated_at = now()
       WHERE veiculo_id = NEW.veiculo_id AND status = 'agendada' AND planos && NEW.planos;
    END IF;
    RETURN NEW;
  END IF;

  IF NEW.status = 'cancelada' AND OLD.status IS DISTINCT FROM 'cancelada' THEN
    UPDATE manut_preventivas_agendadas SET status = 'agendada', os_gerada_id = NULL, updated_at = now()
     WHERE os_gerada_id = NEW.id AND status = 'aberta';
  END IF;

  IF NEW.status = 'concluida' AND OLD.status IS DISTINCT FROM 'concluida' AND NEW.tipo = 'preventiva' THEN
    UPDATE manut_preventivas_agendadas SET status = 'realizada', updated_at = now()
     WHERE os_gerada_id = NEW.id AND status = 'aberta';
    IF jsonb_typeof(NEW.proximas) = 'array' AND jsonb_array_length(NEW.proximas) > 0 THEN
      SELECT array_agg(e->>'codigo') INTO codigos FROM jsonb_array_elements(NEW.proximas) e;
      UPDATE manut_preventivas_agendadas SET status = 'substituida', updated_at = now()
       WHERE veiculo_id = NEW.veiculo_id AND status = 'agendada' AND planos && codigos;
      INSERT INTO manut_preventivas_agendadas (veiculo_id, os_origem_id, planos, proximas, proximo_km, proxima_data, itens, fornecedor, fornecedor_telefone)
      SELECT NEW.veiculo_id, NEW.id, codigos, NEW.proximas,
        (SELECT min((e->>'proximoKm')::numeric)::int FROM jsonb_array_elements(NEW.proximas) e WHERE jsonb_typeof(e->'proximoKm') = 'number'),
        (SELECT min((e->>'proximaData')::date) FROM jsonb_array_elements(NEW.proximas) e WHERE jsonb_typeof(e->'proximaData') = 'string'),
        coalesce((SELECT jsonb_agg(jsonb_build_object('plano_codigo', i.plano_codigo, 'ordem', i.ordem, 'codigo', i.codigo, 'descricao', i.descricao, 'acao', i.acao) ORDER BY i.ordem)
                    FROM manut_os_itens i WHERE i.os_id = NEW.id AND (i.plano_codigo IS NULL OR i.plano_codigo = ANY (codigos))), '[]'::jsonb),
        NEW.fornecedor, NEW.fornecedor_telefone
      ON CONFLICT (os_origem_id) DO NOTHING;
    END IF;
  END IF;
  RETURN NEW;
END;
$$;
REVOKE EXECUTE ON FUNCTION public.manut_preventiva_agendar() FROM PUBLIC, anon, authenticated;

CREATE TRIGGER trg_manut_preventiva_agendar_ins AFTER INSERT ON public.manut_os
  FOR EACH ROW EXECUTE FUNCTION public.manut_preventiva_agendar();
CREATE TRIGGER trg_manut_preventiva_agendar_upd AFTER UPDATE OF status ON public.manut_os
  FOR EACH ROW EXECUTE FUNCTION public.manut_preventiva_agendar();