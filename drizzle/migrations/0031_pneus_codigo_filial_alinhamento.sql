ALTER TABLE public.filiais ADD COLUMN pneu_codigo integer, ADD COLUMN pneu_seq integer NOT NULL DEFAULT 0;
WITH o AS (SELECT id, row_number() OVER (ORDER BY is_matriz DESC, nome) AS n FROM public.filiais)
UPDATE public.filiais f SET pneu_codigo = o.n * 10 FROM o WHERE o.id = f.id;
CREATE UNIQUE INDEX filiais_pneu_codigo_uk ON public.filiais(pneu_codigo) WHERE pneu_codigo IS NOT NULL;

CREATE OR REPLACE FUNCTION public.tg_pneu_numero_fogo() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE _cod integer; _seq integer;
BEGIN
  IF NEW.numero_fogo IS NULL OR btrim(NEW.numero_fogo) = '' THEN
    IF NEW.filial_id IS NULL THEN RAISE EXCEPTION 'Escolha a filial para gerar o número de fogo.'; END IF;
    UPDATE filiais SET pneu_seq = pneu_seq + 1 WHERE id = NEW.filial_id RETURNING pneu_codigo, pneu_seq INTO _cod, _seq;
    IF _cod IS NULL THEN RAISE EXCEPTION 'A filial não tem código de pneu configurado.'; END IF;
    LOOP
      NEW.numero_fogo := _cod::text || '-' || lpad(_seq::text, 2, '0');
      EXIT WHEN NOT EXISTS (SELECT 1 FROM frota_pneus WHERE numero_fogo = NEW.numero_fogo);
      UPDATE filiais SET pneu_seq = pneu_seq + 1 WHERE id = NEW.filial_id RETURNING pneu_seq INTO _seq;
    END LOOP;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER pneu_numero_fogo BEFORE INSERT ON public.frota_pneus FOR EACH ROW EXECUTE FUNCTION public.tg_pneu_numero_fogo();

ALTER TABLE public.frota_pneu_movimentos DROP CONSTRAINT IF EXISTS frota_pneu_movimentos_tipo_check;
ALTER TABLE public.frota_pneu_movimentos ADD CONSTRAINT frota_pneu_movimentos_tipo_check CHECK (tipo IN ('cadastro','montagem','desmontagem','rodizio','inspecao','recapagem','sucata','retorno','transferencia','balanceamento','calibragem'));

CREATE OR REPLACE FUNCTION public.tg_veiculo_leva_pneus() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.filial_id IS DISTINCT FROM OLD.filial_id THEN
    INSERT INTO frota_pneu_movimentos (pneu_id, tipo, veiculo_id, posicao, km_veiculo, custo, motivo, filial_id, usuario_id)
      SELECT p.id, 'transferencia', NEW.id, p.posicao, NEW.km_atual, 0, 'Acompanhou a transferência do veículo', NEW.filial_id, auth.uid()
      FROM frota_pneus p WHERE p.veiculo_id = NEW.id AND p.status = 'montado';
    UPDATE frota_pneus SET filial_id = NEW.filial_id WHERE veiculo_id = NEW.id AND status = 'montado';
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER veiculo_leva_pneus AFTER UPDATE OF filial_id ON public.manut_veiculos FOR EACH ROW EXECUTE FUNCTION public.tg_veiculo_leva_pneus();

CREATE TABLE public.frota_alinhamentos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id uuid NOT NULL REFERENCES public.manut_veiculos(id) ON DELETE CASCADE,
  filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL,
  data date NOT NULL DEFAULT current_date,
  km_veiculo integer,
  custo numeric NOT NULL DEFAULT 0 CHECK (custo >= 0),
  fornecedor text, nf_numero text, oc_numero text, observacao text,
  usuario_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.frota_alinhamentos TO authenticated;
GRANT ALL ON public.frota_alinhamentos TO service_role;
ALTER TABLE public.frota_alinhamentos ENABLE ROW LEVEL SECURITY;
CREATE POLICY alinhamentos_leitura ON public.frota_alinhamentos FOR SELECT TO authenticated USING (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id));
CREATE POLICY alinhamentos_insercao ON public.frota_alinhamentos FOR INSERT TO authenticated WITH CHECK (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id));