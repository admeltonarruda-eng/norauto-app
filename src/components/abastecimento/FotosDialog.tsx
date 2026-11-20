import { nomeRh } from "@/lib/nome-rh";
import { useQuery } from "@tanstack/react-query";
import { PainelLateralContent } from "@/components/dados/PainelLateral";
import { Dialog, DialogContent, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { linkFoto } from "@/lib/foto-evidencia";
import { FOTOS_ABASTECIMENTO } from "@/lib/qr-frota";

export type FotosLanc = { id: string; placa: string | null; data: string; motorista: string | null; foto_bomba: string | null; foto_hodometro: string | null; foto_cupom: string | null };

/** As 3 fotos de evidência que o motorista enviou pelo QR code. */
export function FotosDialog({ lanc, onClose }: { lanc: FotosLanc | null; onClose: () => void }) {
  const fotos = useQuery({
    queryKey: ["abast-fotos", lanc?.id],
    enabled: !!lanc,
    queryFn: async () => {
      const paths = [lanc!.foto_bomba, lanc!.foto_hodometro, lanc!.foto_cupom];
      return Promise.all(paths.map((p) => (p ? linkFoto(p) : Promise.resolve(null))));
    },
  });
  return (
    <Dialog open={!!lanc} onOpenChange={(o) => !o && onClose()}>
      <PainelLateralContent className="max-h-dialog max-w-4xl overflow-y-auto">
        <DialogHeader><DialogTitle>Fotos do abastecimento {lanc ? `— ${lanc.placa} em ${new Date(lanc.data + "T12:00").toLocaleDateString("pt-BR")}${lanc.motorista ? ` · ${nomeRh(lanc.motorista)}` : ""}` : ""}</DialogTitle></DialogHeader>
        <div className="grid gap-3 sm:grid-cols-3">
          {FOTOS_ABASTECIMENTO.map((f, i) => (
            <div key={f.key} className="space-y-1">
              <div className="text-sm font-semibold">{i + 1}. {f.titulo}</div>
              {fotos.isLoading ? <div className="aspect-[3/4] animate-pulse rounded-md bg-muted" />
                : fotos.data?.[i] ? <a href={fotos.data[i]!} target="_blank" rel="noreferrer"><img src={fotos.data[i]!} alt={f.titulo} className="aspect-[3/4] w-full rounded-md border object-contain bg-muted" /></a>
                : <div className="flex aspect-[3/4] items-center justify-center rounded-md bg-muted text-xs text-muted-foreground">Sem foto</div>}
            </div>
          ))}
        </div>
      </PainelLateralContent>
    </Dialog>
  );
}
