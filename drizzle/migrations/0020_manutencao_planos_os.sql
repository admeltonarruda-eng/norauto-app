CREATE TABLE public.manut_planos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  numero_plano int,
  nome text NOT NULL,
  intervalo_km int NOT NULL CHECK (intervalo_km > 0),
  unica_vez boolean NOT NULL DEFAULT false,
  condicao text NOT NULL DEFAULT 'todos' CHECK (condicao IN ('todos','zero_km','cambio_mineral','cambio_zf','acessibilidade','cattani')),
  abre_junto_com text,
  ativo boolean NOT NULL DEFAULT true,
  ordem int NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.manut_plano_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  plano_id uuid NOT NULL REFERENCES public.manut_planos(id) ON DELETE CASCADE,
  ordem int NOT NULL DEFAULT 0,
  codigo text,
  descricao text NOT NULL,
  acao text NOT NULL DEFAULT 'verificar' CHECK (acao IN ('verificar','substituir')),
  exige_hodometro boolean NOT NULL DEFAULT false
);
CREATE TABLE public.manut_veiculos (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  placa text NOT NULL UNIQUE,
  modelo text,
  tipo text,
  contract_id uuid REFERENCES public.contracts(id) ON DELETE SET NULL,
  filial_id uuid REFERENCES public.filiais(id) ON DELETE SET NULL,
  km_inicial int NOT NULL DEFAULT 0,
  km_atual int NOT NULL DEFAULT 0,
  km_atualizado_em date,
  zero_km boolean NOT NULL DEFAULT false,
  cambio text NOT NULL DEFAULT 'mineral' CHECK (cambio IN ('mineral','zf','outro')),
  acessibilidade boolean NOT NULL DEFAULT false,
  padrao_cattani boolean NOT NULL DEFAULT false,
  ativo boolean NOT NULL DEFAULT true,
  observacoes text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.manut_os (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  numero bigint GENERATED ALWAYS AS IDENTITY,
  veiculo_id uuid NOT NULL REFERENCES public.manut_veiculos(id) ON DELETE CASCADE,
  planos text[] NOT NULL DEFAULT '{}',
  tipo text NOT NULL DEFAULT 'preventiva' CHECK (tipo IN ('preventiva','corretiva')),
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','em_execucao','concluida','cancelada')),
  km_abertura int,
  km_fechamento int,
  aberta_em timestamptz NOT NULL DEFAULT now(),
  concluida_em timestamptz,
  mecanico text,
  lider text,
  descricao text,
  observacoes text,
  created_by uuid,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE TABLE public.manut_os_itens (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  os_id uuid NOT NULL REFERENCES public.manut_os(id) ON DELETE CASCADE,
  plano_codigo text,
  ordem int NOT NULL DEFAULT 0,
  codigo text,
  descricao text NOT NULL,
  acao text NOT NULL DEFAULT 'verificar',
  feito boolean NOT NULL DEFAULT false,
  observacao text
);
CREATE INDEX manut_os_veiculo_idx ON public.manut_os(veiculo_id);
CREATE INDEX manut_os_itens_os_idx ON public.manut_os_itens(os_id);

GRANT SELECT, INSERT, UPDATE, DELETE ON public.manut_planos, public.manut_plano_itens, public.manut_veiculos, public.manut_os, public.manut_os_itens TO authenticated;
GRANT ALL ON public.manut_planos, public.manut_plano_itens, public.manut_veiculos, public.manut_os, public.manut_os_itens TO service_role;

ALTER TABLE public.manut_planos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manut_plano_itens ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manut_veiculos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manut_os ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.manut_os_itens ENABLE ROW LEVEL SECURITY;

CREATE POLICY manut_planos_ler ON public.manut_planos FOR SELECT TO authenticated USING (public.sgg_pode(auth.uid()));
CREATE POLICY manut_planos_ins ON public.manut_planos FOR INSERT TO authenticated WITH CHECK (public.frota_pode_editar(auth.uid()));
CREATE POLICY manut_planos_upd ON public.manut_planos FOR UPDATE TO authenticated USING (public.frota_pode_editar(auth.uid())) WITH CHECK (public.frota_pode_editar(auth.uid()));
CREATE POLICY manut_planos_del ON public.manut_planos FOR DELETE TO authenticated USING (public.frota_pode_editar(auth.uid()));
CREATE POLICY manut_itens_ler ON public.manut_plano_itens FOR SELECT TO authenticated USING (public.sgg_pode(auth.uid()));
CREATE POLICY manut_itens_ins ON public.manut_plano_itens FOR INSERT TO authenticated WITH CHECK (public.frota_pode_editar(auth.uid()));
CREATE POLICY manut_itens_upd ON public.manut_plano_itens FOR UPDATE TO authenticated USING (public.frota_pode_editar(auth.uid())) WITH CHECK (public.frota_pode_editar(auth.uid()));
CREATE POLICY manut_itens_del ON public.manut_plano_itens FOR DELETE TO authenticated USING (public.frota_pode_editar(auth.uid()));
CREATE POLICY manut_veiculos_filial ON public.manut_veiculos FOR ALL TO authenticated
  USING (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id))
  WITH CHECK (public.sgg_pode(auth.uid()) AND public.filial_visivel(auth.uid(), filial_id));
CREATE POLICY manut_os_filial ON public.manut_os FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = veiculo_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.manut_veiculos v WHERE v.id = veiculo_id));
CREATE POLICY manut_os_itens_filial ON public.manut_os_itens FOR ALL TO authenticated
  USING (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = os_id))
  WITH CHECK (EXISTS (SELECT 1 FROM public.manut_os o WHERE o.id = os_id));

CREATE OR REPLACE FUNCTION public.manut_os_fechamento() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF NEW.status = 'concluida' AND OLD.status IS DISTINCT FROM 'concluida' THEN
    IF NEW.km_fechamento IS NULL THEN RAISE EXCEPTION 'Informe o hodômetro para encerrar a O.S.'; END IF;
    NEW.concluida_em := coalesce(NEW.concluida_em, now());
    UPDATE public.manut_veiculos SET km_atual = NEW.km_fechamento, km_atualizado_em = current_date
      WHERE id = NEW.veiculo_id AND km_atual < NEW.km_fechamento;
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER manut_os_fechamento BEFORE UPDATE ON public.manut_os FOR EACH ROW EXECUTE FUNCTION public.manut_os_fechamento();
CREATE TRIGGER manut_planos_touch BEFORE UPDATE ON public.manut_planos FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER manut_veiculos_touch BEFORE UPDATE ON public.manut_veiculos FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();
CREATE TRIGGER manut_os_touch BEFORE UPDATE ON public.manut_os FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();