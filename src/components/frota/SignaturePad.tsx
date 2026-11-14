import { useEffect, useRef, useState } from "react";
import { Eraser } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { cn } from "@/lib/utils";

const TAMANHOS = {
  normal: { W: 520, H: 160, traco: 2.4, fonte: 52 },
  // Quadro grande (links de assinatura no celular): mais altura para assinar com o dedo.
  grande: { W: 720, H: 450, traco: 3.6, fonte: 96 },
} as const;

/** Recorta a área em branco em volta do traço, para a assinatura sair grande no PDF e na tela. */
function recortado(canvas: HTMLCanvasElement) {
  const c = canvas.getContext("2d")!;
  const { width: w, height: h } = canvas;
  const px = c.getImageData(0, 0, w, h).data;
  let x0 = w, y0 = h, x1 = -1, y1 = -1;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    if (px[(y * w + x) * 4 + 3] > 0) { if (x < x0) x0 = x; if (x > x1) x1 = x; if (y < y0) y0 = y; if (y > y1) y1 = y; }
  }
  if (x1 < 0) return canvas.toDataURL("image/png");
  const pad = 12;
  x0 = Math.max(0, x0 - pad); y0 = Math.max(0, y0 - pad); x1 = Math.min(w - 1, x1 + pad); y1 = Math.min(h - 1, y1 + pad);
  const out = document.createElement("canvas");
  out.width = x1 - x0 + 1; out.height = y1 - y0 + 1;
  out.getContext("2d")!.drawImage(canvas, x0, y0, out.width, out.height, 0, 0, out.width, out.height);
  return out.toDataURL("image/png");
}

/** Captura a assinatura desenhada (mouse, dedo ou caneta) ou digitada. Devolve PNG em data URL. */
export function SignaturePad({ nome, onChange, tamanho = "normal" }: { nome: string; onChange: (png: string | null) => void; tamanho?: keyof typeof TAMANHOS }) {
  const { W, H, traco, fonte } = TAMANHOS[tamanho];
  const exportar = (cv: HTMLCanvasElement) => (tamanho === "grande" ? recortado(cv) : cv.toDataURL("image/png"));
  const ref = useRef<HTMLCanvasElement>(null);
  const [modo, setModo] = useState<"desenhar" | "digitar">("desenhar");
  const [texto, setTexto] = useState(nome);
  const desenhando = useRef(false);
  const tracos = useRef(0);

  const ctx = () => {
    const c = ref.current!.getContext("2d")!;
    c.lineWidth = traco;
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
    let size = fonte;
    do { c.font = `italic ${size}px "Brush Script MT", "Segoe Script", "Lucida Handwriting", cursive`; size -= 2; } while (c.measureText(t).width > W - 40 && size > 18);
    c.textAlign = "center";
    c.textBaseline = "middle";
    c.fillText(t, W / 2, H / 2 + 4);
    onChange(exportar(ref.current!));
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
        className={cn("w-full touch-none rounded-md border-2 border-dashed bg-card", tamanho === "grande" && "border-primary/40", modo === "desenhar" ? "cursor-crosshair" : "pointer-events-none")}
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
          onChange(exportar(ref.current!));
        }}
      />
      <p className="text-xs text-muted-foreground">{modo === "desenhar" ? `Assine com o mouse, o dedo ou a caneta.${tamanho === "grande" ? " No celular, deite a tela para ter ainda mais espaço." : ""}` : "A assinatura é gerada a partir do nome digitado."}</p>
    </div>
  );
}
