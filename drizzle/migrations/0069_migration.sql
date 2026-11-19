-- Ficha de EPI: encontra o colaborador da ficha em todas as filiais que o usuário pode acessar
-- (não só a filial selecionada no topo) e completa no cadastro só os campos vazios.
CREATE OR REPLACE FUNCTION public.epi_buscar_colaborador_ficha(_cpf text, _nome text, _matricula text)
RETURNS TABLE(id uuid, nome text, cpf text, funcao text, matricula text, admissao date, empresa text, contract_id uuid, tomador text, filial_id uuid, ativo boolean, telefone text, por text)
LANGUAGE sql STABLE SECURITY DEFINER SET search_path TO 'public' AS $$
  WITH base AS (
    SELECT c.* FROM sgg_colaboradores c
    WHERE public.sgg_pode(auth.uid())
      AND (public.is_master(auth.uid()) OR c.filial_id IN (SELECT public.filiais_permitidas(auth.uid())))
  ), d AS (SELECT regexp_replace(coalesce(_cpf,''),'\D','','g') AS cpf, public.nome_norm(_nome) AS nome, ltrim(trim(coalesce(_matricula,'')),'0') AS mat)
  SELECT b.id, b.nome, b.cpf, b.funcao, b.matricula, b.admissao, b.empresa, b.contract_id, b.tomador, b.filial_id, b.ativo, b.telefone,
    CASE WHEN length(d.cpf)=11 AND regexp_replace(coalesce(b.cpf,''),'\D','','g')=d.cpf THEN 'cpf'
         WHEN d.mat<>'' AND ltrim(trim(coalesce(b.matricula,'')),'0')=d.mat THEN 'matricula' ELSE 'nome' END
  FROM base b, d
  WHERE (length(d.cpf)=11 AND regexp_replace(coalesce(b.cpf,''),'\D','','g')=d.cpf)
     OR (d.mat<>'' AND ltrim(trim(coalesce(b.matricula,'')),'0')=d.mat)
     OR (d.nome<>'' AND public.nome_norm(b.nome)=d.nome)
  LIMIT 10
$$;
REVOKE ALL ON FUNCTION public.epi_buscar_colaborador_ficha(text,text,text) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.epi_buscar_colaborador_ficha(text,text,text) TO authenticated;

CREATE OR REPLACE FUNCTION public.epi_completar_colaborador(_id uuid, _cpf text, _funcao text, _matricula text, _admissao date)
RETURNS text[] LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public' AS $$
DECLARE c sgg_colaboradores; feitos text[] := '{}'; v_cpf text := regexp_replace(coalesce(_cpf,''),'\D','','g');
BEGIN
  SELECT * INTO c FROM sgg_colaboradores WHERE id = _id;
  IF NOT FOUND OR NOT public.sgg_pode(auth.uid())
     OR NOT (public.is_master(auth.uid()) OR c.filial_id IN (SELECT public.filiais_permitidas(auth.uid()))) THEN
    RAISE EXCEPTION 'Sem acesso a este colaborador';
  END IF;
  IF coalesce(c.cpf,'') = '' AND length(v_cpf) = 11 THEN
    IF EXISTS (SELECT 1 FROM sgg_colaboradores x WHERE x.id <> _id AND regexp_replace(coalesce(x.cpf,''),'\D','','g') = v_cpf) THEN
      RAISE EXCEPTION 'CPF % já pertence a outro colaborador', v_cpf;
    END IF;
    UPDATE sgg_colaboradores SET cpf = v_cpf WHERE id = _id; feitos := feitos || 'cpf';
  END IF;
  IF coalesce(c.funcao,'') = '' AND coalesce(trim(_funcao),'') <> '' THEN UPDATE sgg_colaboradores SET funcao = trim(_funcao) WHERE id = _id; feitos := feitos || 'funcao'; END IF;
  IF coalesce(c.matricula,'') = '' AND coalesce(trim(_matricula),'') <> '' THEN UPDATE sgg_colaboradores SET matricula = trim(_matricula) WHERE id = _id; feitos := feitos || 'matricula'; END IF;
  IF c.admissao IS NULL AND _admissao IS NOT NULL THEN UPDATE sgg_colaboradores SET admissao = _admissao WHERE id = _id; feitos := feitos || 'admissao'; END IF;
  RETURN feitos;
END $$;
REVOKE ALL ON FUNCTION public.epi_completar_colaborador(uuid,text,text,text,date) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.epi_completar_colaborador(uuid,text,text,text,date) TO authenticated;