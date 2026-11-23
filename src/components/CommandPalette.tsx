import { useEffect, useState } from "react";
import { useNavigate } from "@tanstack/react-router";
import { useQuery } from "@tanstack/react-query";
import {
  CommandDialog,
  CommandEmpty,
  CommandGroup,
  CommandInput,
  CommandItem,
  CommandList,
  CommandSeparator,
} from "@/components/ui/command";
import { NAV, type NavItem } from "@/components/navegacao";
import { usePermissoes } from "@/hooks/use-permissoes";
import { moduloDoCaminho } from "@/lib/permissoes";
import { supabase } from "@/integrations/supabase/client";
import { useAuth, type AppRole } from "@/hooks/use-auth";
import {
  LayoutDashboard,
  KanbanSquare,
  FileText,
  TrendingUp,
  Award,
  ShieldCheck,
  Brain,
  Settings2,
  Users,
  FileSearch,
  Building2,
  Truck,
} from "lucide-react";


const semAcento = (t: string) => t.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
/** Busca por palavras inteiras do texto (sem acento): "pneus" não acha "Repactuação". */
function filtroBusca(value: string, search: string, keywords?: string[]) {
  const alvo = semAcento(`${value} ${(keywords ?? []).join(" ")}`);
  const termos = semAcento(search).split(/\s+/).filter(Boolean);
  if (!termos.length) return 1;
  if (!termos.every((t) => alvo.includes(t))) return 0;
  return alvo.includes(` ${termos[0]}`) || alvo.startsWith(termos[0]!) ? 1 : 0.5;
}

export function CommandPalette() {
  const [open, setOpen] = useState(false);
  const [q, setQ] = useState("");
  const navigate = useNavigate();
  const { isAnyRole, roles } = useAuth();

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if ((e.key === "k" || e.key === "K") && (e.metaKey || e.ctrlKey)) {
        e.preventDefault();
        setOpen((o) => !o);
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const term = q.trim();

  const { data: contracts = [] } = useQuery({
    queryKey: ["cmdk-contracts", term],
    enabled: open && term.length >= 2,
    queryFn: async () => {
      const { data } = await supabase
        .from("contracts")
        .select("id,numero_contrato,contratada")
        .or(`numero_contrato.ilike.%${term}%,contratada.ilike.%${term}%`)
        .limit(8);
      return data ?? [];
    },
  });

  const { data: measurements = [] } = useQuery({
    queryKey: ["cmdk-meas", term],
    enabled: open && term.length >= 2,
    queryFn: async () => {
      const { data } = await supabase
        .from("measurements")
        .select("id,competencia,contract_id,status,contracts(numero_contrato,contratada)")
        .ilike("competencia", `%${term}%`)
        .limit(8);
      return data ?? [];
    },
  });

  const { data: veiculos = [] } = useQuery({
    queryKey: ["cmdk-veiculos", term],
    enabled: open && term.length >= 2,
    queryFn: async () => {
      const t = term.replace(/[^0-9A-Za-z ]/g, "").toUpperCase();
      if (t.length < 2) return [];
      const { data } = await supabase
        .from("manut_veiculos")
        .select("id,placa,modelo,ativo")
        .or(`placa.ilike.%${t.replace(/ /g, "")}%,modelo.ilike.%${t}%`)
        .limit(8);
      return data ?? [];
    },
  });

  const go = (to: string) => {
    setOpen(false);
    setQ("");
    navigate({ to });
  };

  const { pode, ready: permReady } = usePermissoes();
  // Mesma regra do menu lateral: só mostra páginas que o perfil pode abrir.
  const podeVer = (i: NavItem) => {
    const m = moduloDoCaminho(i.to);
    if (m && permReady) return pode(m, "ver");
    return roles.length > 0 && (!i.roles || isAnyRole(i.roles));
  };

  return (
    <CommandDialog open={open} onOpenChange={setOpen} filter={filtroBusca}>
      <CommandInput
        placeholder="Buscar página, veículo, contrato ou medição… (Ctrl+K)"
        value={q}
        onValueChange={setQ}
      />
      <CommandList>
        <CommandEmpty>Nada encontrado.</CommandEmpty>

        {NAV.map((g) => {
          const itens = g.items.filter(podeVer);
          if (!itens.length) return null;
          return (
            <CommandGroup key={g.label} heading={g.label}>
              {itens.map((n) => {
                const Icon = n.icon;
                return (
                  <CommandItem key={n.to} value={`pagina ${g.label} ${n.label}`} onSelect={() => go(n.to)}>
                    <Icon className="mr-2 h-4 w-4" />
                    {n.label}
                    <span className="ml-auto text-3xs text-muted-foreground">{g.label}</span>
                  </CommandItem>
                );
              })}
            </CommandGroup>
          );
        })}

        {veiculos.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Veículos">
              {veiculos.map((v: any) => (
                <CommandItem
                  key={v.id}
                  value={`veiculo placa ${v.placa} ${v.modelo ?? ""}`}
                  onSelect={() => { setOpen(false); setQ(""); navigate({ to: "/gestao-frota", search: { placa: v.placa } }); }}
                >
                  <Truck className="mr-2 h-4 w-4" />
                  <span className="font-medium">{v.placa}</span>
                  {v.modelo && <span className="ml-2 truncate text-xs text-muted-foreground">{v.modelo}</span>}
                  {!v.ativo && <span className="ml-auto text-3xs text-muted-foreground">inativo</span>}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {contracts.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Contratos">
              {contracts.map((c: any) => (
                <CommandItem
                  key={c.id}
                  value={`contrato ${c.numero_contrato} ${c.contratada ?? ""}`}
                  onSelect={() => go(`/contratos/${c.id}`)}
                >
                  <Building2 className="mr-2 h-4 w-4" />
                  <span className="font-medium">{c.numero_contrato}</span>
                  {c.contratada && (
                    <span className="ml-2 truncate text-xs text-muted-foreground">
                      {c.contratada}
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}

        {measurements.length > 0 && (
          <>
            <CommandSeparator />
            <CommandGroup heading="Medições">
              {measurements.map((m: any) => (
                <CommandItem
                  key={m.id}
                  value={`medicao ${m.competencia} ${m.contracts?.numero_contrato ?? ""}`}
                  onSelect={() => go(`/medicoes/${m.id}`)}
                >
                  <FileSearch className="mr-2 h-4 w-4" />
                  <span className="font-medium">{m.competencia}</span>
                  {m.contracts?.numero_contrato && (
                    <span className="ml-2 text-xs text-muted-foreground">
                      {m.contracts.numero_contrato}
                    </span>
                  )}
                  {m.status && (
                    <span className="ml-auto text-3xs uppercase tracking-wider text-muted-foreground">
                      {m.status}
                    </span>
                  )}
                </CommandItem>
              ))}
            </CommandGroup>
          </>
        )}
      </CommandList>
    </CommandDialog>
  );
}
