ALTER TABLE public.billing_fronts
  ADD COLUMN IF NOT EXISTS email_cliente text,
  ADD COLUMN IF NOT EXISTS email_copia_interna text,
  ADD COLUMN IF NOT EXISTS envio_automatico boolean NOT NULL DEFAULT false,
  ADD COLUMN IF NOT EXISTS envio_automatico_desde date;
COMMENT ON COLUMN public.billing_fronts.email_cliente IS 'Client recipients for the closing e-mail (comma/semicolon separated).';
COMMENT ON COLUMN public.billing_fronts.envio_automatico_desde IS 'Only cycles with bmm_previsto on/after this date are dispatched automatically (avoids sending backlog).';

ALTER TABLE public.measurements
  ADD COLUMN IF NOT EXISTS origem text NOT NULL DEFAULT 'manual',
  ADD COLUMN IF NOT EXISTS origem_detalhe text;

CREATE TABLE public.measurement_dispatches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  billing_cycle_id uuid NOT NULL UNIQUE REFERENCES public.billing_cycles(id) ON DELETE CASCADE,
  contract_id uuid NOT NULL REFERENCES public.contracts(id) ON DELETE CASCADE,
  measurement_id uuid REFERENCES public.measurements(id) ON DELETE SET NULL,
  status text NOT NULL,
  motivo text,
  destinatarios text[] NOT NULL DEFAULT '{}',
  enviado_em timestamptz,
  tentativas integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX measurement_dispatches_contract_idx ON public.measurement_dispatches(contract_id);
GRANT SELECT ON public.measurement_dispatches TO authenticated;
GRANT ALL ON public.measurement_dispatches TO service_role;
ALTER TABLE public.measurement_dispatches ENABLE ROW LEVEL SECURITY;
CREATE POLICY md_select ON public.measurement_dispatches FOR SELECT TO authenticated
  USING (public.user_can_access_contract(auth.uid(), contract_id));
CREATE TRIGGER md_touch BEFORE UPDATE ON public.measurement_dispatches FOR EACH ROW EXECUTE FUNCTION public.touch_updated_at();

CREATE TABLE public.automation_locks (
  name text PRIMARY KEY,
  locked_until timestamptz NOT NULL,
  last_run_at timestamptz,
  last_result jsonb
);
GRANT SELECT ON public.automation_locks TO authenticated;
GRANT ALL ON public.automation_locks TO service_role;
ALTER TABLE public.automation_locks ENABLE ROW LEVEL SECURITY;
CREATE POLICY al_select ON public.automation_locks FOR SELECT TO authenticated USING (true);

CREATE OR REPLACE FUNCTION public.try_automation_lock(_name text, _minutes integer)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE ok boolean;
BEGIN
  INSERT INTO automation_locks(name, locked_until) VALUES (_name, now() + make_interval(mins => _minutes))
  ON CONFLICT (name) DO UPDATE SET locked_until = EXCLUDED.locked_until
    WHERE automation_locks.locked_until < now()
  RETURNING true INTO ok;
  RETURN coalesce(ok, false);
END $$;
REVOKE ALL ON FUNCTION public.try_automation_lock(text, integer) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.try_automation_lock(text, integer) TO service_role;

CREATE OR REPLACE FUNCTION public.generate_billing_cycles_system(_competencia date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int; comp date := date_trunc('month', _competencia)::date;
BEGIN
  INSERT INTO billing_cycles (front_id, contract_id, competencia, periodo_inicio, periodo_fim, bmm_previsto, nf_prevista, vencimento, documento_tipo)
  SELECT f.id, f.contract_id, comp, d.periodo_inicio, d.periodo_fim, d.bmm_previsto, d.nf_prevista, d.vencimento, f.tipo_documento
  FROM billing_fronts f
  CROSS JOIN LATERAL billing_planned_dates(f.dia_corte, f.dias_nf_apos_bmm, f.prazo_vencimento_dias, comp, f.dia_emissao_nf) d
  WHERE f.ativo
    AND (f.data_inicio IS NULL OR f.data_inicio <= d.periodo_fim)
    AND (f.data_termino IS NULL OR greatest(f.data_termino, coalesce(f.termino_aditivo_vigente, f.data_termino)) >= d.periodo_inicio)
  ON CONFLICT (front_id, competencia) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;
REVOKE ALL ON FUNCTION public.generate_billing_cycles_system(date) FROM PUBLIC, anon, authenticated;
GRANT EXECUTE ON FUNCTION public.generate_billing_cycles_system(date) TO service_role;