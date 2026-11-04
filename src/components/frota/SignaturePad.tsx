import { useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const W = 520;
const H = 160;

/** Captura a assinatura desenhada (mouse, dedo ou caneta) ou digitada. Devolve PNG em data URL. */
export function SignaturePad({ nome, onChange }: { nome: string; onChange: (png: string | null) => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const [modo, setModo] = useState<"desenhar" | "digitar">("desenhar");
  const [texto, setTexto] = useState(nome);
  const desenhando = useRef(false);
  const tracos = useRef(0);

  const ctx = () => {
    const c = ref.current!.getContext("2d")!;
    c.lineWidth = 2.4;
    c.lineCap = "round";
    c.lineJoin = "round";
    c.strokeStyle = "#1b1c5e";
    c.fillStyle = "#1b1c5e";
    return c;
  };
  const limpar = () => {
    ctx().clearRect(0, 0, W, H);
    tracos.current = 0;
    onChange(null);
  };

  useEffect(() => {
    if (modo !== "digitar") return;
    const c = ctx();
    c.clearRect(0, 0, W, H);
    const t = texto.trim();
    if (!t) return onChange(null);
    let size = 52;
    do { c.font = `italic ${size}px "Brush Script MT", "Segoe Script", "Lucida Handwriting", cursive`; size -= 2; } while (c.measureText(t).width > W - 40 && size > 18);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(t, W / 2, H / 2 + 4);
    onChange(ref.current!.toDataURL("image/png"));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [modo, texto]);

  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => {
    const r = e.currentTarget.getBoundingClientRect();
    return { x: ((e.clientX - r.left) / r.width) * W, y: ((e.clientY - r.top) / r.height) * H };
  };

  return (
    <div className="space-y-2">
      <div className="flex gap-1">
        {(["desenhar", "digitar"] as const).map((m) => (
          <Button key={m} type="button" size="sm" variant={modo === m ? "default" : "outline"} onClick={() => { if (m === "digitar" && !texto.trim()) setTexto(nome); setModo(m); limpar(); }}>
            {m === "desenhar" ? "Desenhar" : "Digitar"}
          </Button>
        ))}
        <Button type="button" size="sm" variant="ghost" className="ml-auto" onClick={limpar}><Eraser className="mr-1 h-4 w-4" />Limpar</Button>
      </div>
      {modo === "digitar" && <Input value={texto} onChange={(e) => setTexto(e.target.value)} placeholder="Seu nome completo" />}
      <canvas
        ref={ref}
        width={W}
        height={H}
        aria-label="Área de assinatura"
        className={cn("w-full touch-none rounded-md border-2 border-dashed bg-card", modo === "desenhar" ? "cursor-crosshair" : "pointer-events-none")}
        style={{ aspectRatio: `${W} / ${H}` }}
        onPointerDown={(e) => {
          if (modo !== "desenhar") return;
          e.currentTarget.setPointerCapture(e.pointerId);
          desenhando.current = true;
          const { x, y } = pos(e);
          const c = ctx();
          c.beginPath();
          c.moveTo(x, y);
        }}
        onPointerMove={(e) => {
          if (!desenhando.current) return;
          const { x, y } = pos(e);
          const c = ctx();
          c.lineTo(x, y);
          c.stroke();
        }}
        onPointerUp={() => {
          if (!desenhando.current) return;
          desenhando.current = false;
          tracos.current += 1;
          onChange(ref.current!.toDataURL("image/png"));
        }}
      />
      <p className="text-xs text-muted-foreground">{modo === "desenhar" ? "Assine com o mouse, o dedo ou a caneta." : "A assinatura é gerada a partir do nome digitado."}</p>
    </div>
  );
}
