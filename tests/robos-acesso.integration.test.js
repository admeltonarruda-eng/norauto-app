/**
 * Teste contra o banco real: cada perfil só vê robôs das filiais liberadas
 * e não altera dados sem permissão. Não cria nem apaga dados quando as regras estão certas.
 *
 * Variáveis:
 *  ROBOS_TESTE_ADMIN_TOKEN  sessão de um admin (vê todas as filiais; serve de referência)
 *  ROBOS_TESTE_USUARIOS     JSON (analista, gestor, fiscal, gerente_geral...): [{ "perfil": "analista", "token": "...", "filiais": ["<uuid>"] | "todas", "podeEditar": false }]
 * Sem as variáveis, o teste é pulado. Rodar: bun test tests/robos-acesso.integration.test.js
 */
import { describe, expect, test } from "bun:test";
import { createClient } from "@supabase/supabase-js";

const URL = process.env["VITE_SUPABASE_URL"];
const KEY = process.env["VITE_SUPABASE_PUBLISHABLE_KEY"];
const ADMIN = process.env["ROBOS_TESTE_ADMIN_TOKEN"];
const USUARIOS = process.env["ROBOS_TESTE_USUARIOS"] ? JSON.parse(process.env["ROBOS_TESTE_USUARIOS"]) : [];
const ativo = Boolean(URL && KEY && ADMIN && USUARIOS.length);
const cliente = (token) => createClient(URL, KEY, { accessToken: async () => token, auth: { persistSession: false } });

describe.skipIf(!ativo)("robôs físicos — filial e permissão no banco", async () => {
  const { data: todos, error } = ativo ? await cliente(ADMIN).from("manut_robos").select("id, codigo, filial_id, observacao") : { data: [] };
  test("referência: admin consegue ler robôs", () => { expect(error ?? null).toBeNull(); expect(todos.length).toBeGreaterThan(0); });

  for (const u of USUARIOS) {
    const liberada = (r) => u.filiais === "todas" || u.filiais.includes(r.filial_id);
    describe(`perfil ${u.perfil}`, () => {
      const db = cliente(u.token);

      test("só vê robôs das filiais liberadas", async () => {
        const { data, error: e } = await db.from("manut_robos").select("id, filial_id");
        expect(e ?? null).toBeNull();
        expect(data.filter((r) => !liberada(r))).toEqual([]);
        expect(data.map((r) => r.id).sort()).toEqual(todos.filter(liberada).map((r) => r.id).sort());
      });

      test("não altera robôs de outras filiais", async () => {
        const fora = todos.filter((r) => !liberada(r));
        for (const r of fora) {
          const { data } = await db.from("manut_robos").update({ observacao: r.observacao }).eq("id", r.id).select("id");
          expect(data ?? []).toEqual([]);
        }
      });

      test("não apaga robôs", async () => {
        for (const r of todos) {
          const { data } = await db.from("manut_robos").delete().eq("id", r.id).select("id");
          expect(data ?? []).toEqual([]);
        }
      });

      if (u.podeEditar) {
        test("com permissão de edição altera robôs da filial liberada", async () => {
          const alvo = todos.filter(liberada);
          expect(alvo.length).toBeGreaterThan(0);
          for (const r of alvo) {
            const { data, error: e } = await db.from("manut_robos").update({ observacao: r.observacao }).eq("id", r.id).select("id");
            expect(e ?? null).toBeNull();
            expect((data ?? []).map((x) => x.id)).toEqual([r.id]);
          }
        });
      }

      if (!u.podeEditar) {
        test("sem permissão de edição não altera robôs da própria filial", async () => {
          for (const r of todos.filter(liberada)) {
            const { data } = await db.from("manut_robos").update({ observacao: r.observacao }).eq("id", r.id).select("id");
            expect(data ?? []).toEqual([]);
          }
        });
        test("sem permissão de edição não cadastra robô", async () => {
          const filial = u.filiais === "todas" ? todos[0].filial_id : u.filiais[0];
          const { error: e } = await db.from("manut_robos").insert({ codigo: `TESTE-NEGADO-${Date.now()}`, nome: "Teste negado", filial_id: filial, status: "operando", ativo: false });
          expect(e).not.toBeNull();
        });
      }
    });
  }
});
