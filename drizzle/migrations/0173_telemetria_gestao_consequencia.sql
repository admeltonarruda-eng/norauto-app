CREATE OR REPLACE FUNCTION public.telemetria_pode_configurar(_u uuid) RETURNS boolean LANGUAGE sql STABLE SECURITY DEFINER SET search_path = public AS $$
  SELECT public.has_role(_u,'admin') OR public.has_role(_u,'gerente_geral') OR public.has_role(_u,'gestor')
$$;
REVOKE EXECUTE ON FUNCTION public.telemetria_pode_configurar(uuid) FROM anon, public;
GRANT EXECUTE ON FUNCTION public.telemetria_pode_configurar(uuid) TO authenticated;

CREATE TABLE public.telemetria_alertas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  codigo text NOT NULL UNIQUE,
  nome text NOT NULL,
  categoria text NOT NULL,
  gravidade text NOT NULL CHECK (gravidade IN ('leve','media','grave','gravissima')),
  pontos integer NOT NULL DEFAULT 0,
  descricao text,
  parametro text,
  ativo boolean NOT NULL DEFAULT true,
  ordem integer NOT NULL DEFAULT 0,
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT, UPDATE ON public.telemetria_alertas TO authenticated;
GRANT ALL ON public.telemetria_alertas TO service_role;
ALTER TABLE public.telemetria_alertas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver alertas" ON public.telemetria_alertas FOR SELECT TO authenticated USING (true);
CREATE POLICY "Criar alertas" ON public.telemetria_alertas FOR INSERT TO authenticated WITH CHECK (public.telemetria_pode_configurar(auth.uid()));
CREATE POLICY "Editar alertas" ON public.telemetria_alertas FOR UPDATE TO authenticated USING (public.telemetria_pode_configurar(auth.uid())) WITH CHECK (public.telemetria_pode_configurar(auth.uid()));

CREATE TABLE public.telemetria_consequencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  gravidade text NOT NULL CHECK (gravidade IN ('leve','media','grave','gravissima')),
  reincidencia integer NOT NULL CHECK (reincidencia >= 1),
  medida text NOT NULL,
  responsavel text NOT NULL,
  prazo_dias integer NOT NULL DEFAULT 2,
  descricao text,
  ativo boolean NOT NULL DEFAULT true,
  UNIQUE (gravidade, reincidencia)
);
GRANT SELECT, INSERT, UPDATE ON public.telemetria_consequencias TO authenticated;
GRANT ALL ON public.telemetria_consequencias TO service_role;
ALTER TABLE public.telemetria_consequencias ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver consequencias" ON public.telemetria_consequencias FOR SELECT TO authenticated USING (true);
CREATE POLICY "Criar consequencias" ON public.telemetria_consequencias FOR INSERT TO authenticated WITH CHECK (public.telemetria_pode_configurar(auth.uid()));
CREATE POLICY "Editar consequencias" ON public.telemetria_consequencias FOR UPDATE TO authenticated USING (public.telemetria_pode_configurar(auth.uid())) WITH CHECK (public.telemetria_pode_configurar(auth.uid()));

CREATE TABLE public.telemetria_config (
  id boolean PRIMARY KEY DEFAULT true CHECK (id),
  janela_dias integer NOT NULL DEFAULT 90 CHECK (janela_dias > 0)
);
GRANT SELECT, UPDATE ON public.telemetria_config TO authenticated;
GRANT ALL ON public.telemetria_config TO service_role;
ALTER TABLE public.telemetria_config ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver config" ON public.telemetria_config FOR SELECT TO authenticated USING (true);
CREATE POLICY "Editar config" ON public.telemetria_config FOR UPDATE TO authenticated USING (public.telemetria_pode_configurar(auth.uid())) WITH CHECK (public.telemetria_pode_configurar(auth.uid()));
INSERT INTO public.telemetria_config (id, janela_dias) VALUES (true, 90);

CREATE TABLE public.telemetria_ocorrencias (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  alerta_id uuid NOT NULL REFERENCES public.telemetria_alertas(id),
  filial_id uuid NOT NULL,
  veiculo_id uuid,
  placa text NOT NULL,
  motorista text NOT NULL,
  colaborador_id uuid,
  ocorrido_em timestamptz NOT NULL,
  valor_medido text,
  local text,
  origem text NOT NULL DEFAULT 'manual' CHECK (origem IN ('manual','api','planilha')),
  externo_id text UNIQUE,
  reincidencia integer,
  medida_sugerida text,
  status text NOT NULL DEFAULT 'aberta' CHECK (status IN ('aberta','em_tratativa','concluida','improcedente')),
  criado_por uuid DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX telemetria_ocorrencias_mot ON public.telemetria_ocorrencias(motorista, ocorrido_em);
GRANT SELECT, INSERT, UPDATE ON public.telemetria_ocorrencias TO authenticated;
GRANT ALL ON public.telemetria_ocorrencias TO service_role;
ALTER TABLE public.telemetria_ocorrencias ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver ocorrencias da filial" ON public.telemetria_ocorrencias FOR SELECT TO authenticated USING (public.filial_visivel(auth.uid(), filial_id));
CREATE POLICY "Registrar ocorrencias na filial" ON public.telemetria_ocorrencias FOR INSERT TO authenticated WITH CHECK (filial_id IN (SELECT public.filiais_permitidas(auth.uid())));
CREATE POLICY "Atualizar status na filial" ON public.telemetria_ocorrencias FOR UPDATE TO authenticated USING (filial_id IN (SELECT public.filiais_permitidas(auth.uid()))) WITH CHECK (filial_id IN (SELECT public.filiais_permitidas(auth.uid())));

CREATE TABLE public.telemetria_tratativas (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  ocorrencia_id uuid NOT NULL REFERENCES public.telemetria_ocorrencias(id) ON DELETE CASCADE,
  medida text NOT NULL,
  descricao text NOT NULL,
  status_apos text NOT NULL CHECK (status_apos IN ('em_tratativa','concluida','improcedente')),
  autor uuid NOT NULL DEFAULT auth.uid(),
  created_at timestamptz NOT NULL DEFAULT now()
);
GRANT SELECT, INSERT ON public.telemetria_tratativas TO authenticated;
GRANT ALL ON public.telemetria_tratativas TO service_role;
ALTER TABLE public.telemetria_tratativas ENABLE ROW LEVEL SECURITY;
CREATE POLICY "Ver tratativas" ON public.telemetria_tratativas FOR SELECT TO authenticated
  USING (EXISTS (SELECT 1 FROM public.telemetria_ocorrencias o WHERE o.id = ocorrencia_id AND public.filial_visivel(auth.uid(), o.filial_id)));
CREATE POLICY "Registrar tratativas" ON public.telemetria_tratativas FOR INSERT TO authenticated
  WITH CHECK (autor = auth.uid() AND EXISTS (SELECT 1 FROM public.telemetria_ocorrencias o WHERE o.id = ocorrencia_id AND o.filial_id IN (SELECT public.filiais_permitidas(auth.uid()))));

INSERT INTO public.telemetria_alertas (codigo, nome, categoria, gravidade, pontos, parametro, descricao, ordem) VALUES
 ('VEL_LEVE','Excesso de velocidade leve','Velocidade','leve',3,'Até 10 km/h acima do limite da via/cerca','Velocidade acima do limite configurado por até 10 km/h.',10),
 ('VEL_MEDIO','Excesso de velocidade médio','Velocidade','media',5,'11 a 20 km/h acima do limite','Velocidade de 11 a 20 km/h acima do limite.',11),
 ('VEL_GRAVE','Excesso de velocidade grave','Velocidade','grave',7,'Mais de 20 km/h acima do limite','Velocidade mais de 20 km/h acima do limite.',12),
 ('VEL_CHUVA','Excesso de velocidade em pista molhada','Velocidade','grave',7,'Acima de 80% do limite com chuva','Velocidade acima do limite reduzido para pista molhada.',13),
 ('FREADA','Frenagem brusca','Condução','media',4,'Desaceleração ≥ 8 km/h/s','Frenagem brusca detectada pelo acelerômetro.',20),
 ('ACELERACAO','Aceleração brusca','Condução','leve',3,'Aceleração ≥ 8 km/h/s','Arrancada brusca.',21),
 ('CURVA','Curva acentuada','Condução','media',4,'Força lateral acima do limite','Curva feita em velocidade inadequada.',22),
 ('RPM','Excesso de rotação (RPM)','Condução','leve',2,'Acima da faixa verde do motor','Motor fora da faixa econômica.',23),
 ('BANGUELA','Ponto morto em descida (banguela)','Condução','grave',7,'Descida em neutro','Veículo em ponto morto em declive.',24),
 ('OCIOSO','Motor ocioso (marcha lenta)','Economia','leve',2,'Mais de 10 min parado ligado','Veículo parado com motor ligado.',30),
 ('CINTO','Condução sem cinto de segurança','Segurança','gravissima',10,'Veículo em movimento sem cinto','Motorista ou passageiro sem cinto.',40),
 ('CELULAR','Uso de celular ao dirigir','Segurança','gravissima',10,'Detecção por câmera','Uso de celular com veículo em movimento.',41),
 ('FADIGA','Fadiga / sonolência','Segurança','gravissima',10,'Detecção por câmera','Sinais de sonolência detectados.',42),
 ('DISTRACAO','Distração ao volante','Segurança','grave',7,'Detecção por câmera','Olhar fora da via por tempo excessivo.',43),
 ('JORNADA','Excesso de jornada / direção contínua','Jornada','grave',7,'Mais de 5h30 sem pausa de 30 min','Descumprimento da Lei 13.103 (direção contínua).',50),
 ('HORARIO','Uso fora do horário autorizado','Uso do veículo','media',5,'Fora da escala/horário permitido','Veículo em uso fora do horário.',60),
 ('CERCA','Saída de cerca eletrônica','Uso do veículo','media',5,'Fora da rota/área permitida','Veículo saiu da área autorizada.',61),
 ('PARADA','Parada não autorizada','Uso do veículo','leve',3,'Parada fora dos pontos previstos','Parada em local não autorizado.',62),
 ('COLISAO','Impacto / colisão detectada','Sinistro','gravissima',10,'Impacto acima do limite','Possível colisão: abrir sinistro e verificar.',70),
 ('VIOLACAO','Violação / desconexão do equipamento','Equipamento','gravissima',10,'Perda de alimentação ou antena','Possível violação do rastreador.',80),
 ('SEM_SINAL','Equipamento sem comunicação','Equipamento','media',0,'Sem posição há mais de 24h','Verificar equipamento; não gera medida ao motorista.',81),
 ('SEM_ID','Condução sem identificação do motorista','Equipamento','media',4,'Sem cartão/RFID','Motorista não se identificou no equipamento.',82);

INSERT INTO public.telemetria_consequencias (gravidade, reincidencia, medida, responsavel, prazo_dias, descricao) VALUES
 ('leve',1,'Feedback / orientação','Supervisor operacional',3,'Conversa de orientação registrada, mostrando o evento.'),
 ('leve',2,'Orientação formal registrada','Supervisor operacional',3,'Orientação por escrito com ciência do motorista.'),
 ('leve',3,'Advertência verbal registrada','Coordenador da operação',2,'Advertência verbal com registro e assinatura.'),
 ('leve',4,'Advertência escrita + reciclagem','Coordenador + RH',5,'Advertência escrita e treinamento de direção defensiva.'),
 ('media',1,'Advertência verbal registrada','Supervisor operacional',2,'Advertência verbal com registro e assinatura.'),
 ('media',2,'Advertência escrita','Coordenador + RH',3,'Advertência escrita assinada.'),
 ('media',3,'Advertência escrita + reciclagem','Coordenador + RH',5,'Treinamento de direção defensiva obrigatório.'),
 ('media',4,'Suspensão (avaliar com RH/jurídico)','Gerente + RH',5,'Suspensão disciplinar conforme CLT.'),
 ('grave',1,'Advertência escrita','Coordenador + RH',2,'Advertência escrita assinada.'),
 ('grave',2,'Suspensão de 1 dia + reciclagem','Gerente + RH',3,'Suspensão e treinamento obrigatório.'),
 ('grave',3,'Suspensão de 3 dias','Gerente + RH',3,'Suspensão disciplinar.'),
 ('grave',4,'Avaliação de desligamento','Gerente geral + RH + jurídico',5,'Análise de dispensa por justa causa.'),
 ('gravissima',1,'Afastamento imediato da direção + suspensão','Gerente + RH',1,'Retirar da escala até a análise; suspensão disciplinar.'),
 ('gravissima',2,'Avaliação de desligamento','Gerente geral + RH + jurídico',3,'Análise de dispensa por justa causa.');