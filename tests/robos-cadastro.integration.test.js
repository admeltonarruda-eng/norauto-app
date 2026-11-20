/**
 * Cadastro autorizado de robôs no banco real, com limpeza ao final.
 * Cria robôs "TESTE-AUTO-<run>-..." e os remove via RPC manut_robos_limpar_teste (só admin,
 * só código TESTE-AUTO-, só criados há < 1 h) — nunca toca robôs reais.
 *
 * Variáveis:
 *  ROBOS_TESTE_ADMIN_TOKEN  sessão de admin (faz a limpeza)
 *  ROBOS_TESTE_EDITORES     JSON: [{ "perfil": "gestor", "token": "...", "filial": "<uuid liberada>", "filialBloqueada": "<uuid>" | null }]
 * Sem as variáveis, o teste é pulado.
 */
import { afterAll, describe, expect, test } from "bun:test";
import { createClient } from "@supabase/supabase-js";

const URL = process.env["VITE_SUPABASE_URL"];
const KEY = process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
const ADMIN = process.env["ROBOS_TESTE_ADMIN_TOKEN"];
const EDITORES = process.env["ROBOS_TESTE_EDITORES"] ? JSON.parse(process.env["ROBOS_TESTE_EDITORES"]) : [];
const ativo = Boolean(URL && KEY && ADMIN && EDITORES.length);
const cliente = (token) => createClient(URL, KEY, { accessToken: async () => token, auth: { persistSession: false } });
const RUN = `TESTE-AUTO-${Date.now().toString(36).toUpperCase()}`;
const criados = [];

describe.skipIf(!ativo)("robôs físicos — cadastro autorizado", () => {
  afterAll(async () => {
    const admin = cliente(ADMIN);
    const { error } = await admin.rpc("manut_robos_limpar_teste", { _prefixo: RUN });
    expect(error ?? null).toBeNull();
    const { data } = await admin.from("manut_robos").select("id").like("codigo", `${RUN}%`);
    expect(data ?? []).toEqual([]); // nada sobrou
  });

  for (const u of EDITORES) {
    describe(`perfil ${u.perfil}`, () => {
      const db = cliente(u.token);

      test("cadastra robô na filial liberada e lê de volta", async () => {
        const codigo = `${RUN}-${u.perfil.toUpperCase()}`;
        const { data, error } = await db.from("manut_robos")
          .insert({ codigo, nome: `Teste ${u.perfil}`, filial_id: u.filial, status: "operando", ativo: false })
          .select("id, codigo, filial_id").single();
        expect(error ?? null).toBeNull();
        criados.push(data.id);
        expect(data.codigo).toBe(codigo);
        expect(data.filial_id).toBe(u.filial);
        const { data: lido } = await db.from("manut_robos").select("id").eq("id", data.id);
        expect(lido.map((r) => r.id)).toEqual([data.id]);
      });

      if (u.filialBloqueada) {
        test("não cadastra robô em filial não liberada", async () => {
          const { error } = await db.from("manut_robos")
            .insert({ codigo: `${RUN}-${u.perfil.toUpperCase()}-NEG`, nome: "Negado", filial_id: u.filialBloqueada, status: "operando", ativo: false });
          expect(error).not.toBeNull();
        });
      }

      test("não consegue usar a limpeza de teste (só admin)", async () => {
        const { error } = await db.rpc("manut_robos_limpar_teste", { _prefixo: RUN });
        expect(error).not.toBeNull();
      });
    });
  }
});
