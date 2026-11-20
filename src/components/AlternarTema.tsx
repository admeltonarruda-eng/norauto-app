import { useEffect, useState } from "react";
import { Monitor, Moon, Sun } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuRadioGroup, DropdownMenuRadioItem, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { useAuth } from "@/hooks/use-auth";
import { supabase } from "@/integrations/supabase/client";
import { CHAVE_TEMA, chaveTemaUsuario, temaEfetivo, type Tema } from "@/lib/tema";

function aplicar(t: Tema) {
  const escuro = temaEfetivo(t, matchMedia("(prefers-color-scheme: dark)").matches) === "escuro";
  document.documentElement.classList.toggle("dark", escuro);
  document.documentElement.style.colorScheme = escuro ? "dark" : "light";
}

export function AlternarTema() {
  const { user } = useAuth();
  const [tema, setTema] = useState<Tema>("sistema");

  // Ao entrar: usa a preferência salva deste usuário (neste navegador).
  useEffect(() => {
    const salvo = (user && localStorage.getItem(chaveTemaUsuario(user.id))) || localStorage.getItem(CHAVE_TEMA) || "sistema";
    const usar = (v: string) => {
      const t = (["claro", "escuro", "sistema"].includes(v) ? v : "sistema") as Tema;
      setTema(t);
      localStorage.setItem(CHAVE_TEMA, t);
      if (user) localStorage.setItem(chaveTemaUsuario(user.id), t);
      aplicar(t);
    };
    usar(salvo);
    // A conta manda: traz o tema salvo no perfil (igual em todos os aparelhos).
    if (!user) return;
    let vivo = true;
    void supabase.from("profiles").select("tema").eq("id", user.id).maybeSingle().then(({ data }) => {
      if (vivo && data?.tema) usar(data.tema);
    });
    return () => { vivo = false; };
  }, [user?.id]);

  // Em "sistema", acompanha a mudança do sistema operacional.
  useEffect(() => {
    if (tema !== "sistema") return;
    const mq = matchMedia("(prefers-color-scheme: dark)");
    const f = () => aplicar("sistema");
    mq.addEventListener("change", f);
    return () => mq.removeEventListener("change", f);
  }, [tema]);

  const escolher = (v: string) => {
    const t = v as Tema;
    setTema(t);
    localStorage.setItem(CHAVE_TEMA, t);
    if (user) {
      localStorage.setItem(chaveTemaUsuario(user.id), t);
      void supabase.from("profiles").update({ tema: t }).eq("id", user.id).then(() => {});
    }
    aplicar(t);
  };

  const Icone = tema === "escuro" ? Moon : tema === "claro" ? Sun : Monitor;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Tema da tela" title="Tema da tela"><Icone className="h-4 w-4" /></Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuRadioGroup value={tema} onValueChange={escolher}>
          <DropdownMenuRadioItem value="claro"><Sun className="mr-2 h-4 w-4" />Claro</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="escuro"><Moon className="mr-2 h-4 w-4" />Escuro</DropdownMenuRadioItem>
          <DropdownMenuRadioItem value="sistema"><Monitor className="mr-2 h-4 w-4" />Igual ao sistema</DropdownMenuRadioItem>
        </DropdownMenuRadioGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}
