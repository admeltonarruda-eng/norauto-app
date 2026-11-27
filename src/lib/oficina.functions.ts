import { createServerFn } from "@tanstack/react-start";
import { z } from "zod";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Database } from "@/integrations/supabase/types";
import { requireSupabaseAuth } from "@/integrations/supabase/auth-middleware";
import { buscarTodas, buscarTodasEmLotes } from "./buscar-todas";
import { URL_PUBLICA, urlAssinatura } from "./os-assinatura";

const id = z.string().uuid();
const servicoInput = z.object({ servicoId: id });
const bucket = "manut-os-anexos";
async function limparUploadNaoRegistrado(db: SupabaseClient<Database>, path: string) {
  const { data, error } = await db.from("manut_os_fotos").select("id").eq("arquivo_path", path).limit(1);
  if (!error && data?.length === 0) await db.storage.from(bucket).remove([path]);
}
async function capacidades(db: SupabaseClient<Database>, uid: string) {
  const [rs, ver, editar, aprovar, manutEditar, manutAprovar] = await Promise.all([
    db.from("user_roles").select("role").eq("user_id", uid),
    db.rpc("tem_permissao", { _uid: uid, _modulo: "oficina", _acao: "ver" }),
    db.rpc("tem_permissao", { _uid: uid, _modulo: "oficina", _acao: "editar" }),
    db.rpc("tem_permissao", { _uid: uid, _modulo: "oficina", _acao: "aprovar" }),
    db.rpc("tem_permissao", { _uid: uid, _modulo: "manutencao", _acao: "editar" }),
    db.rpc("tem_permissao", { _uid: uid, _modulo: "manutencao", _acao: "aprovar" }),
  ]);
  for (const r of [rs, ver, editar, aprovar, manutEditar, manutAprovar]) if (r.error) throw new Error("Não foi possível conferir as permissões do portal.");
  if (!ver.data) throw new Error("Acesso ao Portal da Oficina não liberado.");
  const roles = (rs.data ?? []).map((r) => r.role);
  const gestor = roles.some((r) => ["admin", "gestor", "gerente_geral"].includes(r));
  return { uid, gerenciar: gestor && !!editar.data && !!manutEditar.data, aprovar: gestor && !!aprovar.data && !!manutAprovar.data, editar: !!editar.data, admin: roles.includes("admin") };
}

export const listarPortalOficina = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const caps = await capacidades(context.supabase, context.userId);
  const servicos = await buscarTodas((de, ate) => context.supabase.from("manut_oficina_servicos").select("*").order("created_at", { ascending: false }).range(de, ate));
  if (!servicos.length) return { caps, servicos: [] };
  // IDs já autorizados pela RLS das atribuições; o executor não ganha leitura direta da O.S./financeiro.
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const ordens = await buscarTodasEmLotes([...new Set(servicos.map((s) => s.os_id))], 100, (ids, de, ate) => db.from("manut_os")
    .select("id,numero,tipo,status,contract_id,veiculo:manut_veiculos(placa,modelo,tag_cliente,filial_id,filial:filiais(nome,cnpj))").in("id", ids).order("id").range(de, ate));
  const mapa = new Map(ordens.map((o) => [o.id, o]));
  return { caps, servicos: servicos.map((s) => {
    const o = mapa.get(s.os_id);
    return { ...s, os_numero: o?.numero ?? null, os_tipo: o?.tipo ?? "", os_status: o?.status ?? "", contract_id: o?.contract_id ?? null,
      placa: o?.veiculo?.placa ?? "—", modelo: o?.veiculo?.modelo ?? "", tag: o?.veiculo?.tag_cliente ?? null, filial_id: o?.veiculo?.filial_id ?? null,
      filial_nome: o?.veiculo?.filial?.nome ?? "—", filial_cnpj: o?.veiculo?.filial?.cnpj ?? null };
  }) };
});

export const opcoesPortalOficina = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth]).handler(async ({ context }) => {
  const caps = await capacidades(context.supabase, context.userId);
  if (!caps.gerenciar) throw new Error("Somente gestão autorizada atribui serviços.");
  const ordens = await buscarTodas((de, ate) => context.supabase.from("manut_os")
    .select("id,numero,tipo,planos,veiculo:manut_veiculos(placa)").in("status", ["aberta", "em_execucao"]).order("numero", { ascending: false }).range(de, ate));
  const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
  const pessoas = await buscarTodas((de, ate) => db.from("profiles").select("id,full_name,email").order("full_name").range(de, ate));
  return { ordens, pessoas };
});

export const fontesServicoOficina = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ osId: id }).parse(v)).handler(async ({ data, context }) => {
    const { data: ok, error } = await context.supabase.rpc("oficina_gestor", { _uid: context.userId, _os: data.osId, _acao: "editar" });
    if (error || !ok) throw new Error("Sem acesso à O.S. para atribuição.");
    const [checklist, compra] = await Promise.all([
      context.supabase.from("manut_os_itens").select("id,descricao").eq("os_id", data.osId).order("ordem").limit(500),
      context.supabase.from("manut_os_compra_itens").select("id,descricao,orcamento:manut_os_orcamentos!inner(escolhido,oc_numero)").eq("os_id", data.osId).eq("tipo", "servico").order("ordem").limit(500),
    ]);
    if (checklist.error || compra.error) throw new Error("Não foi possível carregar os serviços da O.S.");
    return { checklist: checklist.data ?? [], compra: (compra.data ?? []).filter((i) => i.orcamento?.escolhido && i.orcamento.oc_numero) };
  });

export const atribuirServicoOficina = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ osId: id, executorId: id, perfil: z.enum(["mecanico", "lavador", "terceiro"]), compraId: id.optional(), checklistId: id.optional(), fornecedor: z.string().trim().max(200), prazo: z.string().regex(/^\d{4}-\d{2}-\d{2}$/).optional() }).parse(v))
  .handler(async ({ data, context }) => {
    const { data: novo, error } = await context.supabase.rpc("oficina_servico_criar", { _os: data.osId, _executor: data.executorId, _perfil: data.perfil,
      ...(data.compraId ? { _compra: data.compraId } : {}), ...(data.checklistId ? { _checklist: data.checklistId } : {}), _fornecedor: data.fornecedor,
      ...(data.prazo ? { _prazo: data.prazo } : {}) });
    if (error) throw new Error(error.message);
    return { id: novo };
  });

export const detalhesServicoOficina = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => servicoInput.parse(v)).handler(async ({ data, context }) => {
    await capacidades(context.supabase, context.userId);
    const { data: servico, error } = await context.supabase.from("manut_oficina_servicos").select("*").eq("id", data.servicoId).maybeSingle();
    if (error || !servico) throw new Error("Serviço não encontrado ou sem acesso.");
    const [es, hs] = await Promise.all([
      context.supabase.from("manut_oficina_evidencias").select("*").eq("servico_id", servico.id).order("created_at").limit(500),
      context.supabase.from("manut_oficina_historico").select("*").eq("servico_id", servico.id).order("created_at", { ascending: false }).limit(200),
    ]);
    if (es.error || hs.error) throw new Error("Não foi possível carregar evidências e histórico.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const fotoIds = (es.data ?? []).map((e) => e.foto_id);
    const fotos = fotoIds.length ? await db.from("manut_os_fotos").select("id,momento,posicao,arquivo_path,legenda").in("id", fotoIds) : { data: [], error: null };
    if (fotos.error) throw new Error("Não foi possível carregar as fotos.");
    const paths = (fotos.data ?? []).map((f) => f.arquivo_path);
    const urls = paths.length ? await db.storage.from(bucket).createSignedUrls(paths, 3600) : { data: [], error: null };
    if (urls.error) throw new Error("Não foi possível abrir os arquivos privados.");
    const mapaUrl = new Map((urls.data ?? []).map((u) => [u.path, u.signedUrl]));
    const mapaFoto = new Map((fotos.data ?? []).map((f) => [f.id, f]));
    const autorIds = [...new Set((hs.data ?? []).map((h) => h.autor_id))];
    const autores = autorIds.length ? await db.from("profiles").select("id,full_name,email").in("id", autorIds) : { data: [], error: null };
    if (autores.error) throw new Error("Não foi possível identificar os autores do histórico.");
    const nomes = new Map((autores.data ?? []).map((a) => [a.id, a.full_name || a.email || "Usuário"]));
    const assinatura = servico.assinatura_id ? await db.from("manut_os_assinaturas").select("token,assinado_em,revogado_em,expira_em,papel,assinado_nome,conteudo_hash").eq("id", servico.assinatura_id).eq("os_id", servico.os_id).maybeSingle() : { data: null, error: null };
    if (assinatura.error) throw new Error("Não foi possível consultar a assinatura.");
    const a = assinatura.data;
    return { servico, evidencias: (es.data ?? []).map((e) => { const f = mapaFoto.get(e.foto_id); return { ...e, momento: f?.momento ?? "", posicao: f?.posicao ?? null, legenda: f?.legenda ?? "", url: f ? mapaUrl.get(f.arquivo_path) ?? null : null }; }),
      historico: (hs.data ?? []).map((h) => ({ ...h, autor_nome: nomes.get(h.autor_id) ?? "Usuário" })),
      assinatura: a ? { papel: a.papel, nome: a.assinado_nome, assinado_em: a.assinado_em, hash: a.conteudo_hash, url: !a.revogado_em && (a.assinado_em || new Date(a.expira_em).getTime() > Date.now()) ? urlAssinatura(a.token) : null } : null };
  });

export const agirServicoOficina = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ servicoId: id, acao: z.enum(["iniciar", "rascunho", "enviar", "validar", "devolver", "cancelar"]), execucao: z.string().max(5000).default(""), resultado: z.string().max(1000).default(""), medicao: z.string().max(1000).default(""), motivo: z.string().max(2000).default("") }).parse(v))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("oficina_servico_acao", { _servico: data.servicoId, _acao: data.acao, _execucao: data.execucao, _resultado: data.resultado, _medicao: data.medicao, _motivo: data.motivo });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const solicitarAssinaturaOficina = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ servicoId: id, papel: z.enum(["mecanico", "lider", "assistente", "responsavel"]) }).parse(v))
  .handler(async ({ data, context }) => {
    const { error } = await context.supabase.rpc("oficina_assinatura_solicitar", { _servico: data.servicoId, _papel: data.papel });
    if (error) throw new Error(error.message);
    return { ok: true };
  });

export const prepararUploadOficina = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ servicoId: id, mime: z.enum(["image/jpeg", "image/png", "image/webp"]) }).parse(v))
  .handler(async ({ data, context }) => {
    const caps = await capacidades(context.supabase, context.userId);
    const { data: s, error } = await context.supabase.from("manut_oficina_servicos").select("id,os_id,executor_id,status,revisao").eq("id", data.servicoId).maybeSingle();
    if (error || !s || s.executor_id !== context.userId || !caps.editar || !["designado", "em_execucao", "ajustes"].includes(s.status)) throw new Error("Serviço não disponível para envio de evidência.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: os, error: oe } = await db.from("manut_os").select("status").eq("id", s.os_id).single();
    if (oe || !["aberta", "em_execucao"].includes(os.status)) throw new Error("O.S. encerrada: envio bloqueado.");
    const ext = data.mime === "image/jpeg" ? "jpg" : data.mime === "image/png" ? "png" : "webp";
    const path = `${s.os_id}/fotos/oficina-${s.id}/r${s.revisao}-${crypto.randomUUID()}.${ext}`;
    const { data: upload, error: ue } = await db.storage.from(bucket).createSignedUploadUrl(path);
    if (ue || !upload) throw new Error("Não foi possível preparar o envio privado.");
    return { path, token: upload.token };
  });

export const registrarUploadOficina = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ servicoId: id, path: z.string().max(300), nome: z.string().trim().min(1).max(200), momento: z.enum(["antes", "depois"]), posicao: z.enum(["frente", "lateral_esquerda", "lateral_direita", "traseira", "chassi", "painel", "interna"]).optional(), legenda: z.string().max(1000) }).parse(v))
  .handler(async ({ data, context }) => {
    const caps = await capacidades(context.supabase, context.userId);
    const { data: s, error } = await context.supabase.from("manut_oficina_servicos").select("*").eq("id", data.servicoId).maybeSingle();
    if (error || !s || s.executor_id !== context.userId || !caps.editar || !["designado", "em_execucao", "ajustes"].includes(s.status)) throw new Error("Sem acesso para registrar esta evidência.");
    const prefix = `${s.os_id}/fotos/oficina-${s.id}/r${s.revisao}-`;
    if (!data.path.startsWith(prefix) || !/^[a-f0-9-]{36}\.(jpg|png|webp)$/.test(data.path.slice(prefix.length))) throw new Error("Arquivo fora deste serviço.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: registrado, error: registradoErro } = await db.from("manut_os_fotos").select("id").eq("arquivo_path", data.path).limit(1);
    if (registradoErro) throw new Error("Não foi possível conferir o arquivo.");
    if (registrado?.length) throw new Error("Esta evidência já está registrada e permanece imutável.");
    const { data: blob, error: fe } = await db.storage.from(bucket).download(data.path);
    if (fe || !blob || blob.size === 0 || blob.size > 10485760) throw new Error("Foto ausente ou maior que 10 MB.");
    const bytes = new Uint8Array(await blob.arrayBuffer());
    const mime = bytes[0] === 255 && bytes[1] === 216 && bytes[2] === 255 ? "image/jpeg" : bytes[0] === 137 && bytes[1] === 80 && bytes[2] === 78 && bytes[3] === 71 ? "image/png" : new TextDecoder().decode(bytes.slice(0, 4)) === "RIFF" && new TextDecoder().decode(bytes.slice(8, 12)) === "WEBP" ? "image/webp" : null;
    if (!mime) { await limparUploadNaoRegistrado(db, data.path); throw new Error("Arquivo não é uma imagem JPG, PNG ou WebP válida."); }
    // O token de upload não define o MIME final: fixa o tipo de imagem conferido nos bytes.
    const { error: me } = await db.storage.from(bucket).update(data.path, blob, { contentType: mime });
    if (me) throw new Error("Não foi possível confirmar o tipo da imagem.");
    const hash = Array.from(new Uint8Array(await crypto.subtle.digest("SHA-256", bytes)), (b) => b.toString(16).padStart(2, "0")).join("");
    const { error: re } = await db.rpc("oficina_evidencia_registrar", { _servico: s.id, _usuario: context.userId, _path: data.path, _nome: data.nome, _mime: mime, _bytes: blob.size, _hash: hash, _momento: data.momento, ...(data.posicao ? { _posicao: data.posicao } : {}), _legenda: data.legenda });
    if (re) { await limparUploadNaoRegistrado(db, data.path); throw new Error(/unique|duplicate/i.test(re.message) ? "Esta foto já está registrada neste serviço." : re.message); }
    return { ok: true };
  });

export const convidarExecutorOficina = createServerFn({ method: "POST" }).middleware([requireSupabaseAuth])
  .inputValidator((v: unknown) => z.object({ nome: z.string().trim().min(2).max(120), email: z.string().trim().toLowerCase().email().max(254) }).parse(v))
  .handler(async ({ data, context }) => {
    const caps = await capacidades(context.supabase, context.userId);
    if (!caps.admin) throw new Error("Somente administrador convida novos executores.");
    const { supabaseAdmin: db } = await import("@/integrations/supabase/client.server");
    const { data: existente, error: pe } = await db.from("profiles").select("id").eq("email", data.email).maybeSingle();
    if (pe) throw new Error("Não foi possível verificar a conta.");
    if (existente) return { existente: true };
    const { data: convite, error } = await db.auth.admin.inviteUserByEmail(data.email, { data: { full_name: data.nome }, redirectTo: `${URL_PUBLICA}/definir-senha` });
    if (error || !convite.user) throw new Error("Não foi possível enviar o convite. Confira o e-mail e a configuração de envio.");
    const { error: re } = await db.from("user_roles").insert({ user_id: convite.user.id, role: "fornecedor" });
    if (re) throw new Error("Convite enviado, mas o perfil não foi liberado. Revise a conta em Usuários.");
    return { existente: false };
  });
