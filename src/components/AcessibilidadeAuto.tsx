import { useEffect } from "react";

/** Completa nomes acessíveis que faltam (só atributos ARIA; nenhum comportamento muda):
 *  botões/links só com ícone recebem aria-label do title ou do ícone; campos sem rótulo recebem o placeholder/title. */
const ICONES: Record<string, string> = {
  "trash-2": "Excluir", trash: "Excluir", pencil: "Editar", "square-pen": "Editar", x: "Fechar", plus: "Adicionar",
  download: "Baixar", upload: "Enviar arquivo", "refresh-cw": "Atualizar", "rotate-cw": "Atualizar", eye: "Ver",
  "eye-off": "Ocultar", copy: "Copiar", search: "Buscar", "chevron-left": "Anterior", "chevron-right": "Próximo",
  "chevron-down": "Expandir", "chevron-up": "Recolher", "external-link": "Abrir em nova aba", printer: "Imprimir",
  "more-horizontal": "Mais opções", ellipsis: "Mais opções", "more-vertical": "Mais opções", check: "Confirmar",
  "arrow-left": "Voltar", "arrow-up": "Subir", "arrow-down": "Descer", settings: "Configurações", filter: "Filtrar",
  "file-spreadsheet": "Exportar planilha", "file-text": "Abrir documento", send: "Enviar", "qr-code": "QR code",
  "message-circle": "Mensagem", info: "Informações", menu: "Menu", bell: "Avisos", "log-out": "Sair", save: "Salvar",
};

function nomeDoIcone(el: Element): string | null {
  const svg = el.querySelector("svg[class*='lucide-']");
  if (!svg) return null;
  for (const c of Array.from(svg.classList)) {
    if (c.startsWith("lucide-") && c !== "lucide-icon") { const k = c.slice(7); if (ICONES[k]) return ICONES[k]; }
  }
  return null;
}

function completar(raiz: ParentNode) {
  raiz.querySelectorAll("button, a[href], [role='button']").forEach((b) => {
    if (b.hasAttribute("aria-label") || b.hasAttribute("aria-labelledby")) return;
    if ((b.textContent ?? "").trim()) return;
    const nome = b.getAttribute("title") || nomeDoIcone(b) || b.querySelector("img")?.getAttribute("alt");
    if (nome) b.setAttribute("aria-label", nome);
  });
  raiz.querySelectorAll("input:not([type=hidden]):not([type=checkbox]):not([type=radio]), select, textarea").forEach((c) => {
    if (c.hasAttribute("aria-label") || c.hasAttribute("aria-labelledby") || c.closest("label")) return;
    if (c.id && document.querySelector(`label[for="${CSS.escape(c.id)}"]`)) return;
    const nome = c.getAttribute("placeholder") || c.getAttribute("title") || c.getAttribute("name");
    if (nome) c.setAttribute("aria-label", nome);
  });
}

export function AcessibilidadeAuto() {
  useEffect(() => {
    let t = 0;
    const rodar = () => { window.clearTimeout(t); t = window.setTimeout(() => completar(document), 200); };
    rodar();
    const obs = new MutationObserver(rodar);
    obs.observe(document.body, { childList: true, subtree: true });
    return () => { obs.disconnect(); window.clearTimeout(t); };
  }, []);
  return null;
}
