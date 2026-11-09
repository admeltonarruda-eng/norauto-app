ALTER TABLE public.frota_pneu_catalogo DROP CONSTRAINT IF EXISTS frota_pneu_catalogo_tipo_check;
ALTER TABLE public.frota_pneu_catalogo ADD CONSTRAINT frota_pneu_catalogo_tipo_check CHECK (tipo IN ('marca','modelo','medida','fornecedor','motivo','recapadora','construcao','aplicacao','banda','indice_carga','servico','local_estoque','borracharia','avaria','motivo_sucata','responsavel'));
INSERT INTO public.frota_pneu_catalogo (tipo, valor) VALUES
('construcao','Radial'),('construcao','Diagonal'),('construcao','Sem câmara'),('construcao','Com câmara'),
('aplicacao','Direcional'),('aplicacao','Tração'),('aplicacao','Livre / Carreta'),('aplicacao','Misto'),('aplicacao','Urbano'),('aplicacao','Rodoviário'),('aplicacao','Off-road'),
('banda','Lisa (rodoviária)'),('banda','Borrachuda (tração)'),('banda','Mista'),('banda','Pré-moldada'),('banda','A quente'),
('indice_carga','146/143 L'),('indice_carga','148/145 M'),('indice_carga','152/148 M'),('indice_carga','121/120 R'),('indice_carga','116/114 R'),
('servico','Montagem'),('servico','Desmontagem'),('servico','Rodízio'),('servico','Calibração'),('servico','Balanceamento'),('servico','Alinhamento'),('servico','Conserto/Remendo'),('servico','Vulcanização'),('servico','Recapagem'),('servico','Inspeção'),
('local_estoque','Almoxarifado'),('local_estoque','Borracharia'),('local_estoque','Recapadora'),('local_estoque','Sucata'),('local_estoque','Em trânsito'),
('avaria','Corte lateral'),('avaria','Bolha'),('avaria','Desgaste irregular'),('avaria','Desgaste no ombro'),('avaria','Desgaste central'),('avaria','Furo'),('avaria','Separação de banda'),('avaria','Talão danificado'),('avaria','Rodou vazio'),
('motivo_sucata','Fim de vida útil'),('motivo_sucata','Carcaça sem condição de recape'),('motivo_sucata','Avaria irreparável'),('motivo_sucata','Limite de recapagens'),('motivo_sucata','Idade da carcaça')
ON CONFLICT (tipo, valor) DO NOTHING;