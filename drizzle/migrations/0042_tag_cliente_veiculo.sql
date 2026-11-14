ALTER TABLE public.manut_veiculos ADD COLUMN IF NOT EXISTS tag_cliente text;
COMMENT ON COLUMN public.manut_veiculos.tag_cliente IS 'TAG / número de identificação do veículo usado pelo cliente (prefixo de frota).';
CREATE INDEX IF NOT EXISTS manut_veiculos_tag_cliente_idx ON public.manut_veiculos (upper(tag_cliente)) WHERE tag_cliente IS NOT NULL;

ALTER TABLE public.manut_os ADD COLUMN IF NOT EXISTS tag_cliente text;
COMMENT ON COLUMN public.manut_os.tag_cliente IS 'TAG do cliente do veículo no momento da abertura da O.S.';

ALTER TABLE public.manut_solicitacoes ADD COLUMN IF NOT EXISTS tag_cliente text;
COMMENT ON COLUMN public.manut_solicitacoes.tag_cliente IS 'TAG do cliente do veículo no momento da solicitação.';

CREATE OR REPLACE FUNCTION public.tg_manut_os_contrato() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.contract_id IS NULL THEN
    SELECT v.contract_id INTO NEW.contract_id FROM public.manut_veiculos v WHERE v.id = NEW.veiculo_id;
  END IF;
  IF NEW.tag_cliente IS NULL OR btrim(NEW.tag_cliente) = '' THEN
    SELECT nullif(btrim(v.tag_cliente), '') INTO NEW.tag_cliente FROM public.manut_veiculos v WHERE v.id = NEW.veiculo_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_manut_os_contrato() FROM PUBLIC, anon, authenticated;

CREATE OR REPLACE FUNCTION public.tg_manut_solicitacao_tag() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.tag_cliente IS NULL OR btrim(NEW.tag_cliente) = '' THEN
    SELECT nullif(btrim(v.tag_cliente), '') INTO NEW.tag_cliente FROM public.manut_veiculos v WHERE v.id = NEW.veiculo_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_manut_solicitacao_tag() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS manut_solicitacao_tag ON public.manut_solicitacoes;
CREATE TRIGGER manut_solicitacao_tag BEFORE INSERT ON public.manut_solicitacoes FOR EACH ROW EXECUTE FUNCTION public.tg_manut_solicitacao_tag();