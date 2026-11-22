/** Orientações de apresentação; não muda a leitura, os bloqueios ou o histórico. */
export function mensagemErroPdfBmm(erro: unknown): string {
  const mensagem = erro instanceof Error ? erro.message : String(erro ?? "");
  const nome = erro instanceof Error ? erro.name : "";
  const texto = `${nome} ${mensagem}`.toLowerCase();
  if (/password|senha|encrypted|protegido/.test(texto)) {
    return "PDF protegido por senha: não foi possível ler o boletim. Solicite ao emissor uma cópia sem senha, autorizada para leitura, e envie-a novamente. Não informe a senha no nome do arquivo.";
  }
  if (/invalidpdf|invalid pdf|invalid.*structure|corrupt|damaged|empty.*pdf|pdf.*vazio/.test(texto)) {
    return "PDF vazio, danificado ou inválido: abra o arquivo para conferir se todas as páginas aparecem. Baixe novamente o original ou exporte um novo PDF pelo sistema de origem; renomear outro arquivo para .pdf não o converte. Envie a nova cópia.";
  }
  if (/sem texto legível|não tem texto legível|escanead|digitalizad/.test(texto)) {
    return "Não foi possível extrair texto suficiente deste PDF; ele pode ser uma digitalização. Solicite o PDF original com texto selecionável ou gere uma cópia com reconhecimento de texto (OCR), mantendo todas as páginas e os valores. Para leitura assistida, use Medições → Conferência de BM (IA) e revise os dados antes de lançar.";
  }
  if (/não segue.*modelo|modelo.*não reconhecido/.test(texto)) {
    return "Formato do boletim não reconhecido nesta importação; isso não significa que o documento esteja incorreto. PDFs de GMINING, DOW e outros fornecedores podem usar um layout diferente. Use Medições → Conferência de BM (IA) ou envie a planilha detalhada .xlsx/.xlsm com a aba de Rateio. Se o arquivo deveria seguir o BMM Norauto, exporte novamente o original completo, com contrato, competência, período, itens QQP, quantidades, preços e totais legíveis; não altere o modelo aprovado pelo cliente apenas para importar.";
  }
  if (/failed to fetch|network|timeout|loading chunk|dynamically imported/.test(texto)) {
    return "A leitura do PDF foi interrompida por uma falha de conexão. Verifique a internet, atualize a página e envie o arquivo novamente. Confira o histórico antes de repetir qualquer lançamento.";
  }
  return mensagem || "Não foi possível ler o PDF. Confira se o arquivo abre corretamente e envie novamente o original completo; se persistir, informe o nome do arquivo e a mensagem exibida.";
}