# Envio de holerites, folha e ponto para assinatura por WhatsApp

## O que o RH vai ver
1. Tela "RH > Envio para assinatura": envia um PDF único com todos ou vários PDFs individuais (holerite, folha ou ponto) e escolhe a competência.
2. O sistema separa o PDF único por página e identifica o colaborador pela matrícula, pelo CPF ou pelo nome. Nos arquivos individuais, só identifica de quem é o documento.
3. Uma prévia mostra quem foi reconhecido, quem ficou pendente (sem identificação ou sem celular) e quem estava duplicado. O RH confere e clica em "Enviar".
4. Cada colaborador recebe no WhatsApp um link próprio, de uso único e com validade, para ver o PDF e assinar.
5. A tela acompanha cada envio: enviado, entregue, lido, assinado, falhou ou expirado. Dá para reenviar um por um e baixar o PDF assinado com o comprovante.

## Regras
- Nada é enviado sem o clique do RH, e o mesmo documento nunca é enviado duas vezes.
- Quem não for identificado com segurança fica pendente; o sistema nunca adivinha.
- O acesso segue o sigilo da folha que já existe, por perfil e filial.
- A assinatura registra data, hora, aparelho e um código de verificação, como a ficha de EPI.

## Dependência
- Envio automático: é preciso conectar o WhatsApp Business da empresa (conexão recusada até agora) e ter um modelo de mensagem aprovado pela Meta (até 48 h).
- Até lá, o mesmo fluxo pode usar o link pronto para clicar.

## Detalhes técnicos
- Novas tabelas: lotes, documentos por colaborador, envios e assinaturas; caixa de entrada do WhatsApp com retorno de status, sem renomear nada do que já existe.
- O PDF é dividido e lido no servidor, com o texto do próprio PDF (e leitura por imagem quando for escaneado), e guardado em armazenamento privado.
- Receptor `/api/public/whatsapp/webhook` com verificação de assinatura e registro durável dos status.
- Assinatura pública `/assinar/rh/$token`, seguindo o padrão do EPI.
- Testes: identificação, não duplicar o envio, expiração do link e acesso por filial.
