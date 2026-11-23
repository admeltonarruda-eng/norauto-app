import { useEffect, useRef } from "react";
import { Button } from "@/components/ui/button";

/** Área para assinar com o dedo; devolve PNG (data URL) ou "" ao limpar. */
export function PadAssinatura({ onChange }: { onChange: (png: string) => void }) {
  const ref = useRef<HTMLCanvasElement>(null), on = useRef(false), riscos = useRef(0);
  useEffect(() => {
    const c = ref.current; if (!c) return;
    const r = c.getBoundingClientRect(); c.width = r.width * 2; c.height = r.height * 2;
    const g = c.getContext("2d")!; g.scale(2, 2); g.lineWidth = 2.2; g.lineCap = "round"; g.strokeStyle = getComputedStyle(c).color;
  }, []);
  const pos = (e: React.PointerEvent<HTMLCanvasElement>) => { const r = e.currentTarget.getBoundingClientRect(); return [e.clientX - r.left, e.clientY - r.top] as const; };
  return (
    <div className="space-y-1">
      <canvas ref={ref} aria-label="Área de assinatura" className="h-32 w-full touch-none rounded-md border bg-background text-foreground"
        onPointerDown={(e) => { e.currentTarget.setPointerCapture(e.pointerId); on.current = true; const g = e.currentTarget.getContext("2d")!; const [x, y] = pos(e); g.beginPath(); g.moveTo(x, y); }}
        onPointerMove={(e) => { if (!on.current) return; const g = e.currentTarget.getContext("2d")!; const [x, y] = pos(e); g.lineTo(x, y); g.stroke(); riscos.current++; }}
        onPointerUp={(e) => { on.current = false; if (riscos.current > 8) onChange(e.currentTarget.toDataURL("image/png")); }} />
      <Button type="button" variant="ghost" size="sm" onClick={() => { const c = ref.current!; c.getContext("2d")!.clearRect(0, 0, c.width, c.height); riscos.current = 0; onChange(""); }}>Limpar assinatura</Button>
    </div>
  );
}
