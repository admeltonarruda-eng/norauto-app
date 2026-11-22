REVOKE ALL ON public.rh_ponto_importacoes,public.rh_ponto_vinculos,public.rh_ponto_termos,public.rh_ponto_historico FROM anon;
REVOKE ALL ON public.rh_ponto_importacoes,public.rh_ponto_vinculos,public.rh_ponto_termos,public.rh_ponto_historico FROM authenticated;
GRANT SELECT(id,colaborador_id,nome,hash,inicio,fim,dias,criado_por,criado_em) ON public.rh_ponto_importacoes TO authenticated;
GRANT SELECT ON public.rh_ponto_vinculos,public.rh_ponto_termos,public.rh_ponto_historico TO authenticated;
GRANT ALL ON public.rh_ponto_importacoes,public.rh_ponto_vinculos,public.rh_ponto_termos,public.rh_ponto_historico TO service_role;