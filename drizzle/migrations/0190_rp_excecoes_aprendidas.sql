CREATE TABLE public.rp_excecoes_aprendidas(
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  filial_id uuid, codigo text NOT NULL REFERENCES public.rp_achados_catalogo(codigo),
  chave text NOT NULL CHECK (length(chave) BETWEEN 3 AND 300),
  motivo_codigo text NOT NULL REFERENCES public.rp_motivos_taxonomia(codigo),
  comentario text NOT NULL CHECK (length(btrim(comentario)) >= 5),
  avaliacao_id uuid NOT NULL REFERENCES public.rp_avaliacoes(id),
  aprovado_por uuid NOT NULL DEFAULT auth.uid(),
  ativo boolean NOT NULL DEFAULT true, desativado_por uuid, desativado_em timestamptz,
  created_at timestamptz NOT NULL DEFAULT now());
CREATE UNIQUE INDEX rp_excecoes_ativa_unica ON public.rp_excecoes_aprendidas(codigo, chave) WHERE ativo;
GRANT SELECT, INSERT, UPDATE ON public.rp_excecoes_aprendidas TO authenticated;
GRANT ALL ON public.rp_excecoes_aprendidas TO service_role;
ALTER TABLE public.rp_excecoes_aprendidas ENABLE ROW LEVEL SECURITY;
CREATE POLICY rp_ex_ver ON public.rp_excecoes_aprendidas FOR SELECT TO authenticated USING ((SELECT public.rp_filial_ve(auth.uid(), filial_id)));
CREATE POLICY rp_ex_inserir ON public.rp_excecoes_aprendidas FOR INSERT TO authenticated WITH CHECK (
  aprovado_por = auth.uid() AND ativo
  AND (public.rp_gestor(auth.uid()) OR public.has_role(auth.uid(),'analista') OR public.has_role(auth.uid(),'fiscal') OR public.has_role(auth.uid(),'gestor'))
  AND EXISTS (SELECT 1 FROM public.rp_avaliacoes a WHERE a.id = avaliacao_id AND public.rp_filial_ve(auth.uid(), a.filial_id)));
CREATE POLICY rp_ex_desativar ON public.rp_excecoes_aprendidas FOR UPDATE TO authenticated USING ((SELECT public.rp_gestor(auth.uid()))) WITH CHECK ((SELECT public.rp_gestor(auth.uid())));

CREATE OR REPLACE FUNCTION public.rp_excecoes_guarda() RETURNS trigger LANGUAGE plpgsql SET search_path=public AS $$
BEGIN
  IF TG_OP = 'DELETE' THEN RAISE EXCEPTION 'Exceções não são excluídas; desative'; END IF;
  IF TG_OP = 'INSERT' THEN
    IF EXISTS (SELECT 1 FROM public.rp_achados_catalogo WHERE codigo = NEW.codigo AND bloqueio_duro) THEN
      RAISE EXCEPTION 'Bloqueio duro não pode virar exceção'; END IF;
    RETURN NEW;
  END IF;
  IF NEW.codigo IS DISTINCT FROM OLD.codigo OR NEW.chave IS DISTINCT FROM OLD.chave OR NEW.motivo_codigo IS DISTINCT FROM OLD.motivo_codigo
     OR NEW.comentario IS DISTINCT FROM OLD.comentario OR NEW.avaliacao_id IS DISTINCT FROM OLD.avaliacao_id OR NEW.aprovado_por IS DISTINCT FROM OLD.aprovado_por
     OR NOT OLD.ativo OR NEW.ativo THEN
    RAISE EXCEPTION 'Exceção aprendida: só é permitido desativar';
  END IF;
  NEW.desativado_por := auth.uid(); NEW.desativado_em := now();
  RETURN NEW;
END $$;
CREATE TRIGGER rp_excecoes_guarda BEFORE INSERT OR UPDATE OR DELETE ON public.rp_excecoes_aprendidas FOR EACH ROW EXECUTE FUNCTION public.rp_excecoes_guarda();
CREATE TRIGGER rp_ex_aud AFTER INSERT OR UPDATE ON public.rp_excecoes_aprendidas FOR EACH ROW EXECUTE FUNCTION public.rp_auditar();
CREATE INDEX IF NOT EXISTS frota_abast_nf_idx ON public.frota_abastecimentos(nf_numero) WHERE nf_numero IS NOT NULL;
CREATE INDEX IF NOT EXISTS frota_abast_foto_cupom_idx ON public.frota_abastecimentos(foto_cupom) WHERE foto_cupom IS NOT NULL;