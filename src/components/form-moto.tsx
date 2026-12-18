import { AreaTexto, Campo, FormAcao } from "@/components/form-acao";
import { BuscarPlaca } from "@/components/buscar-placa";
import { salvarMoto } from "@/app/(app)/clientes/actions";
import { placa } from "@/lib/formato";
import type { Moto } from "@/lib/tipos";

export function FormMoto({ clienteId, moto }: { clienteId: string; moto?: Moto }) {
  const id = moto?.id ?? "nova";
  return (
    <FormAcao
      acao={salvarMoto}
      className="grid gap-3 sm:grid-cols-3"
      botao={moto ? "Salvar moto" : "Cadastrar moto"}
      botaoClasse={moto ? "botao-secundario" : "botao"}
      limpar={!moto}
    >
      <input type="hidden" name="cliente_id" value={clienteId} />
      {moto && <input type="hidden" name="id" value={moto.id} />}
      <Campo rotulo="Placa *" name="placa" id={`placa-${id}`} required defaultValue={placa(moto?.placa)} className="uppercase" />
      <BuscarPlaca sufixo={id} />
      <Campo rotulo="Marca" name="marca" id={`marca-${id}`} defaultValue={moto?.marca ?? ""} placeholder="Honda" />
      <Campo rotulo="Modelo *" name="modelo" id={`modelo-${id}`} required defaultValue={moto?.modelo} placeholder="CG 160 Fan" />
      <Campo rotulo="Ano" name="ano" id={`ano-${id}`} inputMode="numeric" defaultValue={moto?.ano ?? ""} />
      <Campo rotulo="Cor" name="cor" id={`cor-${id}`} defaultValue={moto?.cor ?? ""} />
      <Campo rotulo="Cilindrada" name="cilindrada" id={`cil-${id}`} inputMode="numeric" defaultValue={moto?.cilindrada ?? ""} />
      <Campo rotulo="Km atual" name="km_atual" id={`km-${id}`} inputMode="numeric" defaultValue={moto?.km_atual ?? ""} />
      <Campo rotulo="Chassi" name="chassi" id={`chassi-${id}`} defaultValue={moto?.chassi ?? ""} className="sm:col-span-2" />
      <AreaTexto rotulo="Observações" name="observacoes" id={`obs-${id}`} rows={2} defaultValue={moto?.observacoes ?? ""} className="sm:col-span-3" />
    </FormAcao>
  );
}
