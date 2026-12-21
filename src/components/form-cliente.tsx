import { CampoDocumento } from "@/components/campo-documento";
import { CampoEndereco } from "@/components/campo-endereco";
import { AreaTexto, Campo, FormAcao } from "@/components/form-acao";
import { salvarCliente } from "@/app/(app)/clientes/actions";
import type { Cliente } from "@/lib/tipos";

export function FormCliente({ cliente, voltarPara }: { cliente?: Cliente; voltarPara?: string }) {
  return (
    <FormAcao
      acao={salvarCliente}
      className="cartao grid gap-4 p-5 sm:grid-cols-2"
      botao={cliente ? "Salvar" : "Cadastrar cliente"}
    >
      {cliente && <input type="hidden" name="id" value={cliente.id} />}
      {voltarPara && <input type="hidden" name="voltar_para" value={voltarPara} />}
      <Campo rotulo="Nome *" name="nome" required defaultValue={cliente?.nome} className="sm:col-span-2" />
      <Campo rotulo="Telefone / WhatsApp" name="telefone" type="tel" defaultValue={cliente?.telefone ?? ""} />
      <CampoDocumento defaultValue={cliente?.cpf_cnpj ?? ""} nascimentoInicial={cliente?.data_nascimento} situacaoInicial={cliente?.cpf_situacao} />
      <Campo rotulo="E-mail" name="email" type="email" defaultValue={cliente?.email ?? ""} />
      <CampoEndereco defaultValue={cliente?.endereco ?? ""} />
      <Campo rotulo="Como nos conheceu" name="como_conheceu" placeholder="Indicação, Instagram, passou na frente..." defaultValue={cliente?.como_conheceu ?? ""} />
      <Campo rotulo="Quem indicou" name="indicado_por" defaultValue={cliente?.indicado_por ?? ""} />
      <input type="hidden" name="tem_aviso_whatsapp" value="1" />
      <label className="flex items-start gap-2 text-sm sm:col-span-2">
        <input type="checkbox" name="aceita_avisos_whatsapp" defaultChecked={cliente?.aceita_avisos_whatsapp !== false} className="mt-0.5 size-4 accent-amarelo" />
        <span>
          <span className="text-papel">Aceita avisos da OS pelo WhatsApp</span>
          <span className="block text-apagado">Moto pronta e orçamento. Desmarque se o cliente pedir para não receber.</span>
        </span>
      </label>
      <AreaTexto rotulo="Observações" name="observacoes" defaultValue={cliente?.observacoes ?? ""} className="sm:col-span-2" />
    </FormAcao>
  );
}
