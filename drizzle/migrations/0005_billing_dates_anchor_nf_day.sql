ALTER TABLE public.billing_fronts ADD COLUMN IF NOT EXISTS dia_emissao_nf integer;
COMMENT ON COLUMN public.billing_fronts.dia_emissao_nf IS 'Day of the billing month when the NF must be issued; BMM date = NF date - dias_nf_apos_bmm.';

DROP FUNCTION IF EXISTS public.billing_planned_dates(int, int, int, date);
CREATE OR REPLACE FUNCTION public.billing_planned_dates(_dia_corte int, _dias_nf int, _prazo int, _comp date, _dia_nf int)
RETURNS TABLE(periodo_inicio date, periodo_fim date, bmm_previsto date, nf_prevista date, vencimento date)
LANGUAGE plpgsql IMMUTABLE SET search_path = public AS $$
DECLARE m date := date_trunc('month', _comp)::date; pf date; last_day int;
BEGIN
  IF _dia_nf IS NOT NULL AND _dia_nf > 0 THEN
    last_day := extract(day FROM (m + interval '1 month' - interval '1 day'))::int;
    nf_prevista := m + (least(_dia_nf, last_day) - 1);
    bmm_previsto := nf_prevista - greatest(coalesce(_dias_nf,0),0);
    pf := bmm_previsto - 1;
  ELSE
    IF coalesce(_dia_corte,0) <= 0 OR _dia_corte >= 28 THEN pf := m - 1;
    ELSE pf := m + (_dia_corte - 1); END IF;
    bmm_previsto := pf + 1;
    nf_prevista := bmm_previsto + greatest(coalesce(_dias_nf,0),0);
  END IF;
  periodo_fim := pf;
  IF pf = (date_trunc('month', pf) + interval '1 month' - interval '1 day')::date THEN
    periodo_inicio := date_trunc('month', pf)::date;
  ELSE
    periodo_inicio := (pf - interval '1 month')::date + 1;
  END IF;
  vencimento := nf_prevista + greatest(coalesce(_prazo,0),0);
  RETURN NEXT;
END $$;

CREATE OR REPLACE FUNCTION public.generate_billing_cycles(_competencia date)
RETURNS integer LANGUAGE plpgsql SECURITY DEFINER SET search_path = public AS $$
DECLARE n int; comp date := date_trunc('month', _competencia)::date;
BEGIN
  IF NOT (has_role(auth.uid(),'admin') OR has_role(auth.uid(),'gestor') OR has_role(auth.uid(),'analista')) THEN
    RAISE EXCEPTION 'Sem permissão para gerar o faturamento do mês';
  END IF;
  INSERT INTO billing_cycles (front_id, contract_id, competencia, periodo_inicio, periodo_fim, bmm_previsto, nf_prevista, vencimento, documento_tipo, updated_by)
  SELECT f.id, f.contract_id, comp, d.periodo_inicio, d.periodo_fim, d.bmm_previsto, d.nf_prevista, d.vencimento, f.tipo_documento, auth.uid()
  FROM billing_fronts f
  CROSS JOIN LATERAL billing_planned_dates(f.dia_corte, f.dias_nf_apos_bmm, f.prazo_vencimento_dias, comp, f.dia_emissao_nf) d
  WHERE f.ativo
    AND (f.data_inicio IS NULL OR f.data_inicio <= d.periodo_fim)
    AND (f.data_termino IS NULL OR greatest(f.data_termino, coalesce(f.termino_aditivo_vigente, f.data_termino)) >= d.periodo_inicio)
  ON CONFLICT (front_id, competencia) DO NOTHING;
  GET DIAGNOSTICS n = ROW_COUNT;
  RETURN n;
END $$;