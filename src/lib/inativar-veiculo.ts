/** Soft delete pelo cliente autenticado existente; RLS continua sendo a autoridade. */
export async function inativarVeiculo(cliente: any, id: string) {
  if (!id.trim()) throw new Error("Veículo não identificado.");
  const { data, error } = await cliente.from("manut_veiculos")
    .update({ ativo: false }).eq("id", id).eq("ativo", true).select("id,ativo").single();
  if (error) throw new Error(error.message);
  if (!data || data.id !== id || data.ativo !== false) throw new Error("A inativação não foi confirmada. Atualize a lista e confira o acesso ao veículo.");
}
