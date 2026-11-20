import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { ImagePlus, Loader2 } from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { NORAUTO_LOGO_URL, cnpjRaiz, iniciaisCliente, listarLogosClientes } from "@/lib/client-logo";

export const CLIENTE_LOGOS_KEY = ["cliente-logos"] as const;

export function useClientLogos() {
  return useQuery({
    queryKey: CLIENTE_LOGOS_KEY,
    queryFn: listarLogosClientes,
    staleTime: 10 * 60 * 1000,
    select: (rows) => new Map(rows.map((r) => [r.cnpj_raiz, r.logo_url])),
  });
}

export function useClientLogoUrl(cnpj: string | null | undefined): string | null {
  const { data } = useClientLogos();
  const raiz = cnpjRaiz(cnpj);
  return (raiz && data?.get(raiz)) || null;
}

/** Logo do cliente; sem logo, mostra as iniciais num selo. */
export function ClientLogo({
  cnpj, nome, className,
}: { cnpj: string | null | undefined; nome?: string | null; className?: string }) {
  const url = useClientLogoUrl(cnpj);
  if (url) {
    return <img src={url} alt={nome ? `Logo ${nome}` : "Logo do cliente"} className={cn("h-8 w-auto max-w-[120px] object-contain", className)} loading="lazy" />;
  }
  return (
    <span
      title={nome ?? undefined}
      className={cn("inline-flex h-8 min-w-8 items-center justify-center rounded-md bg-muted px-1.5 text-xs font-bold text-muted-foreground", className)}
    >
      {iniciaisCliente(nome)}
    </span>
  );
}

/** Cabeçalho de relatório: Norauto à esquerda, título no meio e logo do cliente à direita, na mesma linha. */
export function ReportLogosHeader({
  cnpj, nome, titulo, subtitulo, className, sempreVisivel = false,
}: {
  cnpj?: string | null; nome?: string | null; titulo?: string; subtitulo?: string;
  className?: string; sempreVisivel?: boolean;
}) {
  const url = useClientLogoUrl(cnpj);
  return (
    <div
      className={cn(
        "items-center gap-4 border-b-2 border-accent pb-2 mb-3",
        sempreVisivel ? "flex" : "hidden print:flex",
        className,
      )}
    >
      <div className="flex w-[120px] shrink-0 justify-start sm:w-[180px]">
        <img src={NORAUTO_LOGO_URL} alt="Norauto Rent a Car" className="h-10 w-auto max-w-full object-contain sm:h-12" />
      </div>
      <div className="min-w-0 flex-1 text-center">
        {titulo && <div className="text-sm font-bold leading-tight text-foreground sm:text-base">{titulo}</div>}
        {subtitulo && <div className="text-xs text-muted-foreground sm:text-sm">{subtitulo}</div>}
      </div>
      <div className="flex w-[120px] shrink-0 justify-end sm:w-[180px]">
        {url ? (
          <img src={url} alt={nome ? `Logo ${nome}` : "Logo do cliente"} className="h-10 w-auto max-w-full object-contain sm:h-12" />
        ) : nome ? (
          <span className="text-right text-xs font-bold text-primary">{nome}</span>
        ) : null}
      </div>
    </div>
  );
}

/** Reduz a imagem enviada para PNG pequeno (até 600×240) e devolve como data URL. */
async function reduzirParaPng(file: File): Promise<string> {
  const src = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((ok, fail) => {
      const i = new Image();
      i.onload = () => ok(i);
      i.onerror = () => fail(new Error("Imagem inválida"));
      i.src = src;
    });
    const k = Math.min(1, 600 / img.naturalWidth, 240 / img.naturalHeight);
    const c = document.createElement("canvas");
    c.width = Math.max(1, Math.round(img.naturalWidth * k));
    c.height = Math.max(1, Math.round(img.naturalHeight * k));
    c.getContext("2d")!.drawImage(img, 0, 0, c.width, c.height);
    return c.toDataURL("image/png");
  } finally {
    URL.revokeObjectURL(src);
  }
}

/** Botão para trocar/enviar a logo do cliente (admin, gestor e gerente geral). */
export function ClientLogoUpload({ cnpj, nome }: { cnpj: string | null | undefined; nome: string | null | undefined }) {
  const { isAnyRole, user } = useAuth();
  const qc = useQueryClient();
  const input = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const raiz = cnpjRaiz(cnpj);
  if (!raiz || !isAnyRole(["admin", "gestor", "gerente_geral"])) return null;

  const onFile = async (f: File | undefined) => {
    if (!f) return;
    if (!f.type.startsWith("image/")) return toast.error("Envie uma imagem (PNG, JPG, SVG ou WebP).");
    if (f.size > 5 * 1024 * 1024) return toast.error("Imagem muito grande (máx. 5 MB).");
    setBusy(true);
    try {
      const dataUrl = await reduzirParaPng(f);
      const { error } = await supabase.from("cliente_logos").upsert({
        cnpj_raiz: raiz,
        cliente_nome: nome ?? raiz,
        logo_url: dataUrl,
        fonte: "enviado pelo usuário",
        atualizado_por: user?.id ?? null,
        updated_at: new Date().toISOString(),
      });
      if (error) throw error;
      await qc.invalidateQueries({ queryKey: CLIENTE_LOGOS_KEY });
      toast.success("Logo do cliente atualizada.");
    } catch (e) {
      toast.error(e instanceof Error ? e.message : "Não foi possível salvar a logo.");
    } finally {
      setBusy(false);
      if (input.current) input.current.value = "";
    }
  };

  return (
    <>
      <input ref={input} type="file" accept="image/*" className="hidden" onChange={(e) => onFile(e.target.files?.[0])} />
      <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-xs" disabled={busy} onClick={() => input.current?.click()}>
        {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <ImagePlus className="h-3.5 w-3.5" />}
        Trocar logo
      </Button>
    </>
  );
}

const normNome = (s: string | null | undefined) => (s ?? "").normalize("NFD").replace(/[\u0300-\u036f]/g, "").toUpperCase().replace(/[^A-Z0-9]/g, "");

/** Liga nome de cliente → CNPJ (contratos visíveis + logos cadastradas), para achar a logo só pelo nome. */
export function useCnpjPorNomeCliente() {
  const logos = useQuery({ queryKey: CLIENTE_LOGOS_KEY, queryFn: listarLogosClientes, staleTime: 10 * 60 * 1000 });
  const contratos = useQuery({
    queryKey: ["cliente-nomes-cnpj"],
    staleTime: 10 * 60 * 1000,
    queryFn: async () => {
      const { data, error } = await supabase.from("contracts").select("contratada, cnpj");
      if (error) throw error;
      return data ?? [];
    },
  });
  const m = new Map<string, string>();
  for (const r of logos.data ?? []) if (r.cliente_nome) m.set(normNome(r.cliente_nome), r.cnpj_raiz);
  for (const c of contratos.data ?? []) if (c.contratada && c.cnpj && !m.has(normNome(c.contratada))) m.set(normNome(c.contratada), c.cnpj);
  return (nome: string | null | undefined) => m.get(normNome(nome)) ?? null;
}

/** Padrão único: logo do cliente + nome. Usa o CNPJ quando houver; senão acha pelo nome. */
export function ClienteNome({
  nome, cnpj, tamanho = "sm", className, nomeClassName,
}: { nome: string | null | undefined; cnpj?: string | null; tamanho?: "xs" | "sm" | "md"; className?: string; nomeClassName?: string }) {
  const porNome = useCnpjPorNomeCliente();
  const doc = cnpj ?? porNome(nome);
  const alt = tamanho === "xs" ? "h-6 min-w-6 max-w-full text-3xs" : tamanho === "md" ? "h-9 min-w-9 max-w-full" : "h-7 min-w-7 max-w-full text-3xs";
  const caixa = tamanho === "xs" ? "w-12" : tamanho === "md" ? "w-24" : "w-16";
  return (
    <span className={cn("inline-flex min-w-0 items-center gap-2", className)}>
      <span className={cn("flex shrink-0 items-center justify-center", caixa)}><ClientLogo cnpj={doc} nome={nome} className={alt} /></span>
      <span className={cn("min-w-0 truncate", nomeClassName)} title={nome ?? undefined}>{nome ?? "—"}</span>
    </span>
  );
}
