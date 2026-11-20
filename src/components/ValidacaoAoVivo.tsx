import { useEffect } from "react";

/** Mostra, logo abaixo do campo, a mensagem da validação que o campo já tem (required, type, min, max, pattern).
 *  Só visual: não cria nem muda regras, não toca valores nem o envio do formulário. */
type Campo = HTMLInputElement | HTMLSelectElement | HTMLTextAreaElement;
const tocados = new WeakSet<Element>();
const mensagens = new WeakMap<Element, HTMLElement>();

function ehCampo(el: EventTarget | null): el is Campo {
  return el instanceof HTMLInputElement || el instanceof HTMLSelectElement || el instanceof HTMLTextAreaElement;
}

function atualizar(el: Campo) {
  if (!el.willValidate || !el.closest("form") || el.type === "hidden") return;
  const valido = el.checkValidity();
  let msg = mensagens.get(el);
  if (valido) {
    el.removeAttribute("aria-invalid");
    if (msg) { msg.remove(); mensagens.delete(el); }
    return;
  }
  el.setAttribute("aria-invalid", "true");
  if (!msg || !msg.isConnected) {
    msg = document.createElement("p");
    msg.className = "erro-campo";
    msg.id = `erro-${Math.random().toString(36).slice(2, 9)}`;
    msg.setAttribute("role", "alert");
    el.setAttribute("aria-describedby", msg.id);
    el.insertAdjacentElement("afterend", msg);
    mensagens.set(el, msg);
  }
  msg.textContent = el.validationMessage;
}

export function ValidacaoAoVivo() {
  useEffect(() => {
    const limparOrfas = () => document.querySelectorAll<HTMLElement>("p.erro-campo").forEach((p) => {
      const campo = p.previousElementSibling;
      if (!campo || !ehCampo(campo) || campo.checkValidity()) p.remove();
    });
    const aoSair = (e: Event) => { if (ehCampo(e.target)) { tocados.add(e.target); atualizar(e.target); } };
    const aoDigitar = (e: Event) => { if (ehCampo(e.target) && tocados.has(e.target)) atualizar(e.target); };
    const aoInvalido = (e: Event) => { if (ehCampo(e.target)) { tocados.add(e.target); atualizar(e.target); } };
    const t = window.setInterval(limparOrfas, 2000);
    document.addEventListener("focusout", aoSair, true);
    document.addEventListener("input", aoDigitar, true);
    document.addEventListener("change", aoDigitar, true);
    document.addEventListener("invalid", aoInvalido, true);
    return () => {
      window.clearInterval(t);
      document.removeEventListener("focusout", aoSair, true);
      document.removeEventListener("input", aoDigitar, true);
      document.removeEventListener("change", aoDigitar, true);
      document.removeEventListener("invalid", aoInvalido, true);
    };
  }, []);
  return null;
}
