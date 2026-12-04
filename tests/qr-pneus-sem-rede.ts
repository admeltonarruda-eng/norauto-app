import { vi } from "vitest";
// Qualquer tentativa de serviço externo deve falhar, nunca usar credenciais reais.
vi.stubGlobal("fetch", () => { throw new Error("Rede proibida nesta suíte isolada"); });
