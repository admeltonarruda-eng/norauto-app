-- Cadastros reaproveitáveis da O.S.: fornecedores/oficinas, mecânicos, líderes de oficina e responsáveis Norauto.
CREATE TABLE public.manut_os_cadastros (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tipo text NOT NULL CHECK (tipo IN ('fornecedor','mecanico','lider','responsavel')),
  nome text NOT NULL CHECK (length(btrim(nome)) >= 2),
  nome_chave text GENERATED ALWAYS AS (lower(btrim(regexp_replace(nome, '\s+', ' ', 'g')))) STORED,
  contato text,
  ativo boolean NOT NULL DEFAULT true,
  usos integer NOT NULL DEFAULT 0,
  ultimo_uso timestamptz,
  criado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (tipo, nome_chave)
);
COMMENT ON TABLE public.manut_os_cadastros IS 'Nomes reaproveitados nas O.S. (fornecedor, mecânico, líder, responsável Norauto). Excluir = ativo false; o aprendizado automático não reativa.';

GRANT SELECT, INSERT, UPDATE, DELETE ON public.manut_os_cadastros TO authenticated;
GRANT ALL ON public.manut_os_cadastros TO service_role;
ALTER TABLE public.manut_os_cadastros ENABLE ROW LEVEL SECURITY;
CREATE POLICY manut_os_cadastros_ver ON public.manut_os_cadastros FOR SELECT TO authenticated USING ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY manut_os_cadastros_incluir ON public.manut_os_cadastros FOR INSERT TO authenticated WITH CHECK ((SELECT public.sgg_pode(auth.uid())));
CREATE POLICY manut_os_cadastros_editar ON public.manut_os_cadastros FOR UPDATE TO authenticated USING ((SELECT public.sgg_pode(auth.uid()))) WITH CHECK ((SELECT public.sgg_pode(auth.uid())));

-- Aprende os nomes usados numa O.S.: cria os novos, soma o uso, completa contato vazio; nunca reativa um nome excluído.
CREATE OR REPLACE FUNCTION public.manut_os_cadastro_aprender(_itens jsonb)
RETURNS integer LANGUAGE plpgsql SECURITY INVOKER SET search_path = public AS $$
DECLARE _n integer := 0; _i jsonb;
BEGIN
  FOR _i IN SELECT * FROM jsonb_array_elements(coalesce(_itens, '[]'::jsonb)) LOOP
    CONTINUE WHEN coalesce(_i->>'tipo','') NOT IN ('fornecedor','mecanico','lider','responsavel')
      OR length(btrim(coalesce(_i->>'nome',''))) < 2;
    INSERT INTO public.manut_os_cadastros (tipo, nome, contato, usos, ultimo_uso)
    VALUES (_i->>'tipo', btrim(regexp_replace(_i->>'nome', '\s+', ' ', 'g')), nullif(btrim(coalesce(_i->>'contato','')), ''), 1, now())
    ON CONFLICT (tipo, nome_chave) DO UPDATE
      SET usos = manut_os_cadastros.usos + 1, ultimo_uso = now(),
          contato = coalesce(manut_os_cadastros.contato, EXCLUDED.contato);
    _n := _n + 1;
  END LOOP;
  RETURN _n;
END $$;
REVOKE ALL ON FUNCTION public.manut_os_cadastro_aprender(jsonb) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.manut_os_cadastro_aprender(jsonb) TO authenticated, service_role;

-- Carga inicial com os nomes já usados nas O.S. e nos pedidos de assinatura.
INSERT INTO public.manut_os_cadastros (tipo, nome, contato, usos, ultimo_uso)
SELECT tipo, (array_agg(nome ORDER BY quando DESC))[1], (array_agg(contato ORDER BY quando DESC) FILTER (WHERE contato IS NOT NULL))[1], count(*), max(quando)
FROM (
  SELECT 'fornecedor' AS tipo, btrim(regexp_replace(fornecedor, '\s+', ' ', 'g')) AS nome, nullif(btrim(fornecedor_telefone), '') AS contato, created_at AS quando FROM public.manut_os WHERE length(btrim(coalesce(fornecedor,''))) >= 2
  UNION ALL SELECT 'mecanico', btrim(regexp_replace(mecanico, '\s+', ' ', 'g')), NULL, created_at FROM public.manut_os WHERE length(btrim(coalesce(mecanico,''))) >= 2
  UNION ALL SELECT 'lider', btrim(regexp_replace(lider, '\s+', ' ', 'g')), NULL, created_at FROM public.manut_os WHERE length(btrim(coalesce(lider,''))) >= 2
  UNION ALL SELECT CASE papel WHEN 'mecanico' THEN 'mecanico' ELSE 'responsavel' END, btrim(regexp_replace(nome, '\s+', ' ', 'g')), nullif(btrim(contato), ''), criado_em FROM public.manut_os_assinaturas WHERE length(btrim(coalesce(nome,''))) >= 2
) s
GROUP BY tipo, lower(nome)
ON CONFLICT (tipo, nome_chave) DO NOTHING;