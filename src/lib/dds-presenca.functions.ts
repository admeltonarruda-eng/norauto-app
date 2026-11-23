// Presença no DDS pelo QR code: público; o token do DDS (64 hex) + CPF do colaborador da mesma filial autorizam.
import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import { cpfIgual } from "@/lib/sst-cipa-dds";

const TOKEN = z.string().regex(/^[a-f0-9]{64}$/);

export const dadosDds = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => z.object({ token: TOKEN }).parse(i))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: d } = await db.from("sst_dds").select("tema,data,conduzido_por,encerrado,filial_id").eq("token", data.token).maybeSingle();
    if (!d) return { encontrado: false as const };
    const { data: f } = await db.from("filiais").select("nome").eq("id", d.filial_id).maybeSingle();
    return { encontrado: true as const, tema: d.tema, data: d.data, conduzido_por: d.conduzido_por, encerrado: d.encerrado, filial: f?.nome ?? "" };
  });

export const registrarPresencaDds = createServerFn({ method: "POST" })
  .inputValidator((i: unknown) => z.object({ token: TOKEN, cpf: z.string().min(11).max(14), assinatura: z.string().startsWith("data:image/png;base64,").max(400_000) }).parse(i))
  .handler(async ({ data }) => {
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: d } = await db.from("sst_dds").select("id,encerrado,filial_id,tema,data").eq("token", data.token).maybeSingle();
    if (!d) return { ok: false as const, erro: "DDS não encontrado." };
    if (d.encerrado) return { ok: false as const, erro: "Este DDS já foi encerrado." };
    const digitos = data.cpf.replace(/\D/g, "");
    const { data: cs } = await db.from("sgg_colaboradores").select("id,nome,cpf").eq("filial_id", d.filial_id).eq("ativo", true).not("cpf", "is", null);
    const c = (cs ?? []).find((x) => cpfIgual(x.cpf, digitos));
    if (!c) return { ok: false as const, erro: "CPF não encontrado nesta filial. Procure quem conduz o DDS." };
    const conteudo = `DDS ${d.id}|${d.tema}|${d.data}|${c.id}|${data.assinatura}`;
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(conteudo))), (b) => b.toString(16).padStart(2, "0")).join("");
    const { getRequestHeader } = await import("@tanstack/react-start/server");
    const ip = (getRequestHeader("cf-connecting-ip") ?? getRequestHeader("x-forwarded-for") ?? "").split(",")[0]!.trim().slice(0, 60);
    const { error } = await db.from("sst_dds_presencas").upsert({ dds_id: d.id, colaborador_id: c.id, origem: "qr", assinatura_png: data.assinatura, assinatura_sha256: hash, assinatura_ip: ip || null, registrado_em: new Date().toISOString() }, { onConflict: "dds_id,colaborador_id" });
    if (error) return { ok: false as const, erro: "Não foi possível registrar agora. Tente de novo." };
    return { ok: true as const, nome: String(c.nome).split(" ")[0] };
  });
