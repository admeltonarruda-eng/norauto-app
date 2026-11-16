-- Atestado de sistema de freio, rodas e direção: um por O.S.; obrigatório para concluir (exceto preventiva só de lavagem).
CREATE TABLE public.manut_os_atestados (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL UNIQUE REFERENCES public.manut_os(id) ON DELETE CASCADE,
  itens jsonb NOT NULL DEFAULT '[]'::jsonb CHECK (jsonb_typeof(itens) = 'array'),
  km integer CHECK (km IS NULL OR km >= 0),
  inspecao_em timestamptz NOT NULL DEFAULT now(),
  responsavel text,
  funcao text,
  observacoes text,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.manut_os_atestados TO authenticated;
GRANT ALL ON public.manut_os_atestados TO service_role;
ALTER TABLE public.manut_os_atestados ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_os_atestados_filial ON public.manut_os_atestados FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_atestados.os_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = manut_os_atestados.os_id));

-- Trava junto com a O.S. (concluída/cancelada não muda mais)
CREATE TRIGGER manut_os_atestados_guard BEFORE INSERT OR UPDATE OR DELETE ON public.manut_os_atestados
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_anexos_guard();

CREATE OR REPLACE FUNCTION public.tg_manut_os_atestado_touch()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  NEW.updated_at := now();
  RETURN NEW;
END $$;
CREATE TRIGGER manut_os_atestados_touch BEFORE UPDATE ON public.manut_os_atestados
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_atestado_touch();

-- Conclusão: exige o atestado completo (cada item OK/NC/NA, NC com observação, responsável pela inspeção)
CREATE OR REPLACE FUNCTION public.tg_manut_os_atestado_conclusao()
RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
DECLARE _a public.manut_os_atestados; _falta text[] := '{}'; _n int; _so_lavagem boolean;
BEGIN
  IF NEW.status = 'concluida' AND OLD.status IS DISTINCT FROM 'concluida' THEN
    _so_lavagem := NEW.tipo = 'preventiva' AND cardinality(COALESCE(NEW.planos, '{}')) > 0
      AND NOT EXISTS (SELECT 1 FROM unnest(NEW.planos) AS c(codigo)
                      WHERE NOT EXISTS (SELECT 1 FROM manut_planos p WHERE p.codigo = c.codigo AND p.intervalo_dias IS NOT NULL));
    IF NOT _so_lavagem THEN
      SELECT * INTO _a FROM manut_os_atestados WHERE os_id = NEW.id;
      IF NOT FOUND THEN
        _falta := array_append(_falta, 'atestado de freio, rodas e direção'::text);
      ELSE
        SELECT count(*) INTO _n FROM jsonb_array_elements(_a.itens) e WHERE COALESCE(e->>'estado', '') IN ('ok','nc','na');
        IF _n < 12 THEN _falta := array_append(_falta, ('avaliação em ' || (12 - _n) || ' item(ns) do atestado de freio')::text); END IF;
        SELECT count(*) INTO _n FROM jsonb_array_elements(_a.itens) e WHERE e->>'estado' = 'nc' AND length(btrim(COALESCE(e->>'obs', ''))) < 3;
        IF _n > 0 THEN _falta := array_append(_falta, ('observação em ' || _n || ' item(ns) não conforme(s) do atestado de freio')::text); END IF;
        IF btrim(COALESCE(_a.responsavel, '')) = '' THEN _falta := array_append(_falta, 'responsável pela inspeção de freio'::text); END IF;
      END IF;
      IF array_length(_falta, 1) > 0 THEN
        RAISE EXCEPTION 'Para concluir a O.S. falta: %.', array_to_string(_falta, '; ');
      END IF;
    END IF;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER manut_os_atestado_conclusao BEFORE UPDATE ON public.manut_os
  FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_atestado_conclusao();