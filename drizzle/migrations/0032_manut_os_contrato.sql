ALTER TABLE public.manut_os ADD COLUMN IF NOT EXISTS contract_id uuid REFERENCES public.contracts(id) ON DELETE SET NULL;
COMMENT ON COLUMN public.manut_os.contract_id IS 'Contrato do veículo no momento da abertura da O.S. (fica gravado mesmo se o veículo mudar de contrato depois).';
CREATE INDEX IF NOT EXISTS manut_os_contract_idx ON public.manut_os (contract_id, aberta_em);

CREATE OR REPLACE FUNCTION public.tg_manut_os_contrato() RETURNS trigger
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
BEGIN
  IF NEW.contract_id IS NULL THEN
    SELECT v.contract_id INTO NEW.contract_id FROM public.manut_veiculos v WHERE v.id = NEW.veiculo_id;
  END IF;
  RETURN NEW;
END $$;
REVOKE ALL ON FUNCTION public.tg_manut_os_contrato() FROM PUBLIC, anon, authenticated;

DROP TRIGGER IF EXISTS manut_os_contrato ON public.manut_os;
CREATE TRIGGER manut_os_contrato BEFORE INSERT ON public.manut_os FOR EACH ROW EXECUTE FUNCTION public.tg_manut_os_contrato();

-- O.S. já existentes: contrato atual do veículo (não há registro histórico anterior).
UPDATE public.manut_os o SET contract_id = v.contract_id
  FROM public.manut_veiculos v WHERE v.id = o.veiculo_id AND o.contract_id IS NULL AND v.contract_id IS NOT NULL;