import { useQuery } from "@tanstack/react-query";
import { supabase } from "@/integrations/supabase/client";

export type VeiculoQr = { id: string; placa: string; modelo: string | null; km_atual: number | null; filial: string | null; tag_cliente?: string | null };

/** Veículo da placa lida no QR code (só se o usuário tiver acesso à filial do veículo). */
export function useVeiculoQr(placa: string) {
  return useQuery({
    queryKey: ["veiculo-qr", placa],
    queryFn: async (): Promise<VeiculoQr | null> => {
      const { data, error } = await supabase.rpc("veiculo_qr", { _placa: placa });
      if (error) throw error;
      return (data?.[0] as VeiculoQr | undefined) ?? null;
    },
  });
}

export const hojeSP = () => new Date(Date.now() - 3 * 3600e3).toISOString().slice(0, 10);
