ALTER TABLE public.rp_decisoes_humanas DROP CONSTRAINT IF EXISTS rp_decisoes_humanas_acao_check;
ALTER TABLE public.rp_decisoes_humanas ADD CONSTRAINT rp_decisoes_humanas_acao_check CHECK (acao IN ('aprovar','aprovar_com_ressalva','rejeitar','solicitar_ajuste','encaminhar_gestor'));
CREATE OR REPLACE FUNCTION public.rp_decisao_validar() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=public AS $$
DECLARE a record; f record; m record; prim record;
BEGIN
  SELECT * INTO a FROM public.rp_avaliacoes WHERE id = NEW.avaliacao_id;
  SELECT lancado_por, valor_total INTO f FROM public.frota_abastecimentos WHERE id = a.abastecimento_id;
  IF f.lancado_por IS NOT NULL AND f.lancado_por = NEW.usuario_id THEN RAISE EXCEPTION 'Segregação: quem lançou não pode decidir o próprio abastecimento'; END IF;
  IF NEW.acao <> 'encaminhar_gestor' AND public.rp_nivel_usuario(NEW.usuario_id) < public.rp_nivel_exigido(f.valor_total, a.filial_id) THEN RAISE EXCEPTION 'Fora da sua alçada para este valor'; END IF;
  IF NEW.acao = 'encaminhar_gestor' AND public.rp_nivel_usuario(NEW.usuario_id) < 1 THEN RAISE EXCEPTION 'Sem perfil de revisão'; END IF;
  SELECT * INTO m FROM public.rp_motivos_taxonomia WHERE codigo = NEW.motivo_codigo;
  IF m IS NULL OR NOT m.ativo THEN RAISE EXCEPTION 'Motivo inexistente ou inativo'; END IF;
  IF m.exige_anexo AND COALESCE(btrim(NEW.anexo_path),'') = '' THEN RAISE EXCEPTION 'Este motivo exige anexo'; END IF;
  IF NEW.acao IN ('aprovar','aprovar_com_ressalva') AND m.exige_segundo_aprovador THEN
    SELECT * INTO prim FROM public.rp_decisoes_humanas WHERE avaliacao_id = NEW.avaliacao_id ORDER BY created_at DESC LIMIT 1;
    IF prim IS NULL OR prim.etapa <> 'primeira' THEN NEW.etapa := 'primeira';
    ELSE
      IF prim.usuario_id = NEW.usuario_id THEN RAISE EXCEPTION 'O segundo aprovador precisa ser outra pessoa'; END IF;
      NEW.etapa := 'segunda';
    END IF;
  ELSE NEW.etapa := 'unica';
  END IF;
  RETURN NEW;
END $$;
REVOKE EXECUTE ON FUNCTION public.rp_decisao_validar() FROM PUBLIC, anon, authenticated;