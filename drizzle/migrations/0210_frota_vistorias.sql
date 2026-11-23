CREATE TABLE public.frota_vistorias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  veiculo_id uuid NOT NULL REFERENCES public.manut_veiculos(id) ON DELETE RESTRICT,
  tipo text NOT NULL CHECK (tipo IN ('entrega','retorno')),
  realizada_em timestamptz NOT NULL DEFAULT now(),
  km integer,
  contract_id uuid,
  fotos jsonb NOT NULL DEFAULT '{}'::jsonb,
  avarias jsonb NOT NULL DEFAULT '[]'::jsonb,
  observacoes text,
  aceite_nome text,
  aceite_em timestamptz,
  created_by uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX frota_vistorias_veiculo_idx ON public.frota_vistorias(veiculo_id, realizada_em DESC);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.frota_vistorias TO authenticated;
GRANT ALL ON public.frota_vistorias TO service_role;
ALTER TABLE public.frota_vistorias ENABLE ROW LEVEL SECURITY;
CREATE POLICY frota_vistorias_acesso ON public.frota_vistorias FOR ALL TO authenticated
USING ((SELECT sgg_pode(auth.uid())) AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = frota_vistorias.veiculo_id))
WITH CHECK ((SELECT sgg_pode(auth.uid())) AND EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = frota_vistorias.veiculo_id));
CREATE OR REPLACE FUNCTION public.frota_vistoria_trava() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF OLD.aceite_em IS NOT NULL THEN RAISE EXCEPTION 'Vistoria com aceite do cliente não pode ser alterada'; END IF;
  IF TG_OP = 'DELETE' THEN RETURN OLD; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER frota_vistoria_trava BEFORE UPDATE OR DELETE ON public.frota_vistorias FOR EACH ROW EXECUTE FUNCTION public.frota_vistoria_trava();