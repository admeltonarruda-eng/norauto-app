CREATE OR REPLACE FUNCTION public.e_rh(_u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(_u,'admin') OR public.has_role(_u,'gerente_geral') OR public.has_role(_u,'gestor') OR public.has_role(_u,'analista')
$$;
REVOKE EXECUTE ON FUNCTION public.e_rh(uuid) FROM public, anon;
GRANT EXECUTE ON FUNCTION public.e_rh(uuid) TO authenticated, service_role;

CREATE TABLE public.config_lembretes_aniversario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ativo boolean NOT NULL DEFAULT true,
  dias_antecedencia integer NOT NULL DEFAULT 0 CHECK (dias_antecedencia IN (0,1,3,7)),
  hora_envio time NOT NULL DEFAULT '08:00',
  canal text NOT NULL DEFAULT 'app' CHECK (canal IN ('app','email','app_email')),
  destinatarios jsonb NOT NULL DEFAULT '[]'::jsonb,
  timezone text NOT NULL DEFAULT 'America/Sao_Paulo',
  criado_em timestamptz NOT NULL DEFAULT now(),
  atualizado_em timestamptz NOT NULL DEFAULT now(),
  criado_por uuid,
  atualizado_por uuid
);
GRANT SELECT, INSERT, UPDATE ON public.config_lembretes_aniversario TO authenticated;
GRANT ALL ON public.config_lembretes_aniversario TO service_role;
ALTER TABLE public.config_lembretes_aniversario ENABLE ROW LEVEL SECURITY;
CREATE POLICY cla_ver ON public.config_lembretes_aniversario FOR SELECT TO authenticated USING ((select public.e_rh((select auth.uid()))));
CREATE POLICY cla_ins ON public.config_lembretes_aniversario FOR INSERT TO authenticated WITH CHECK ((select public.has_role((select auth.uid()),'admin')));
CREATE POLICY cla_upd ON public.config_lembretes_aniversario FOR UPDATE TO authenticated USING ((select public.has_role((select auth.uid()),'admin'))) WITH CHECK ((select public.has_role((select auth.uid()),'admin')));

CREATE OR REPLACE FUNCTION public.cla_carimbo() RETURNS trigger LANGUAGE plpgsql SET search_path = public AS $$
BEGIN
  IF TG_OP = 'INSERT' THEN NEW.criado_por := coalesce(auth.uid(), NEW.criado_por); NEW.criado_em := now(); END IF;
  NEW.atualizado_por := auth.uid(); NEW.atualizado_em := now();
  RETURN NEW;
END $$;
CREATE TRIGGER cla_carimbo BEFORE INSERT OR UPDATE ON public.config_lembretes_aniversario FOR EACH ROW EXECUTE FUNCTION public.cla_carimbo();

CREATE TABLE public.log_lembretes_aniversario (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  colaborador_id uuid NOT NULL,
  colaborador_nome text,
  dia_aniversario text,
  ano_referencia integer NOT NULL,
  tipo text NOT NULL CHECK (tipo IN ('no_dia','antecedencia')),
  canal text NOT NULL CHECK (canal IN ('app','email')),
  data_envio timestamptz,
  status text NOT NULL DEFAULT 'ignorado' CHECK (status IN ('enviado','falha','ignorado')),
  chave_idempotencia text NOT NULL UNIQUE,
  mensagem_erro text,
  criado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX log_lembretes_aniv_criado_idx ON public.log_lembretes_aniversario (criado_em DESC);
GRANT SELECT ON public.log_lembretes_aniversario TO authenticated;
GRANT ALL ON public.log_lembretes_aniversario TO service_role;
ALTER TABLE public.log_lembretes_aniversario ENABLE ROW LEVEL SECURITY;
CREATE POLICY lla_ver ON public.log_lembretes_aniversario FOR SELECT TO authenticated USING ((select public.e_rh((select auth.uid()))));

CREATE TABLE public.aniversariantes_consultas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL,
  mes integer NOT NULL,
  ano integer NOT NULL,
  consultado_em timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX aniversariantes_consultas_user_idx ON public.aniversariantes_consultas (user_id, consultado_em DESC);
GRANT SELECT, INSERT ON public.aniversariantes_consultas TO authenticated;
GRANT ALL ON public.aniversariantes_consultas TO service_role;
ALTER TABLE public.aniversariantes_consultas ENABLE ROW LEVEL SECURITY;
CREATE POLICY ac_ins ON public.aniversariantes_consultas FOR INSERT TO authenticated WITH CHECK (user_id = (select auth.uid()) AND (select public.e_rh((select auth.uid()))));
CREATE POLICY ac_ver ON public.aniversariantes_consultas FOR SELECT TO authenticated USING ((select public.has_role((select auth.uid()),'admin')));