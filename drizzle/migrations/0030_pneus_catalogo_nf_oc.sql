CREATE TABLE public.frota_pneu_catalogo (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('marca','modelo','medida','fornecedor','motivo','recapadora')),
  valor text NOT NULL,
  ativo boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tipo, valor)
);
GRANT SELECT, INSERT, UPDATE, DELETE ON public.frota_pneu_catalogo TO authenticated;
GRANT ALL ON public.frota_pneu_catalogo TO service_role;
ALTER TABLE public.frota_pneu_catalogo ENABLE ROW LEVEL SECURITY;
CREATE POLICY catalogo_leitura ON public.frota_pneu_catalogo FOR SELECT TO authenticated USING (public.sgg_pode(auth.uid()));
CREATE POLICY catalogo_escrita ON public.frota_pneu_catalogo FOR ALL TO authenticated USING (public.sgg_pode(auth.uid())) WITH CHECK (public.sgg_pode(auth.uid()));
INSERT INTO public.frota_pneu_catalogo (tipo, valor) VALUES
 ('marca','Michelin'),('marca','Pirelli'),('marca','Bridgestone'),('marca','Goodyear'),('marca','Continental'),('marca','Firestone'),('marca','Dunlop'),('marca','Xbri'),
 ('modelo','X Multi Z'),('modelo','FR01'),('modelo','R268'),('modelo','KMAX S'),('modelo','Liso / direcional'),('modelo','Borrachudo / tração'),
 ('medida','275/80 R22.5'),('medida','295/80 R22.5'),('medida','215/75 R17.5'),('medida','235/75 R17.5'),('medida','205/75 R16C'),('medida','225/75 R16C'),
 ('motivo','Desgaste normal'),('motivo','Corte / rasgo'),('motivo','Bolha'),('motivo','Desgaste irregular'),('motivo','Rodou vazio'),('motivo','Fim de vida útil'),('motivo','Recapagem reprovada');
ALTER TABLE public.frota_pneus ADD COLUMN fornecedor text, ADD COLUMN nf_numero text, ADD COLUMN oc_numero text;
ALTER TABLE public.frota_pneu_movimentos ADD COLUMN fornecedor text, ADD COLUMN nf_numero text, ADD COLUMN oc_numero text;