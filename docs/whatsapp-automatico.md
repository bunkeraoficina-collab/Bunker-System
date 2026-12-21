# Aviso de moto pronta no WhatsApp

## Como funciona hoje (grátis, sem contratar nada)

1. A OS vai para **Pronta** (pelo quadro ou pela própria OS).
2. Na OS aparece uma faixa verde: **"A moto está pronta. Avise o cliente no WhatsApp"**. No quadro, o cartão mostra **Avisar no WhatsApp** até alguém avisar.
3. Clicou, o WhatsApp abre (no celular ou no WhatsApp Web) já na conversa do cliente, com a mensagem escrita. É só apertar **enviar**.
4. A OS guarda quem avisou e quando. No quadro, o cartão passa a mostrar **Cliente avisado**.

A mensagem é editada em **Configurações → WhatsApp: aviso de moto pronta**. Campos que o sistema troca sozinho: `{nome}`, `{moto}`, `{placa}`, `{os}`, `{total}`, `{horario}`, `{oficina}`, `{link}`.

O número do cliente é conferido antes: precisa ter DDD e, se for celular, o 9 na frente. O sistema põe o +55 sozinho. Se o cliente pedir para não receber avisos, desmarque **Aceita avisos da OS pelo WhatsApp** no cadastro dele.

Limite: o WhatsApp não deixa um site mandar mensagem sem alguém apertar "enviar". Para isso existe a API oficial (abaixo).

## Envio 100% automático (API oficial da Meta), desligado por padrão

O sistema já está pronto para isso. Falta só a parte da Meta, que é do dono:

1. **Conta no Gerenciador de Negócios da Meta** (business.facebook.com), em nome da oficina.
2. **Um número só para isso.** Um chip novo é o mais simples: o número que entra na API **sai do app WhatsApp comum** (não dá para usar o mesmo número no celular e na API). Dá para usar o próprio número da oficina se aceitarem deixar de usar o app nele.
3. Em developers.facebook.com: criar um app do tipo **Business**, adicionar o produto **WhatsApp**, ligar o número e verificar por SMS.
4. **Cartão de crédito** na conta do WhatsApp (Meta cobra por mensagem).
5. **Criar o modelo de mensagem** (WhatsApp Manager → Modelos de mensagem):
   - Nome: `moto_pronta` · Categoria: **Utilidade** · Idioma: **Português (BR)**
   - Texto:
     ```
     Olá, {{1}}! Sua {{2}} está pronta para retirada (OS #{{3}}). Total: {{4}}.
     Pode passar aqui {{5}}. Qualquer dúvida, responda esta mensagem.
     ```
   - A Meta costuma aprovar em minutos ou poucas horas.
6. **Gerar um token permanente**: Configurações do negócio → Usuários do sistema → criar um usuário (Admin) → Gerar token com as permissões `whatsapp_business_messaging` e `whatsapp_business_management`.
7. Na **Cloudflare** (Workers → bunker-the-system → Settings → Variables and Secrets), criar dois **Secrets**:
   - `WHATSAPP_TOKEN`: o token do passo 6
   - `WHATSAPP_PHONE_ID`: o "Phone number ID" que aparece em WhatsApp → API Setup (não é o número de telefone)
8. No sistema, **Configurações → WhatsApp**: ligar **Enviar sozinho pela API oficial**. Se quiser que vá sem ninguém clicar, ligar também **Avisar sozinho ao marcar a OS como pronta**.

### Custo aproximado

- Criar conta, app e modelo: grátis.
- Cada aviso de "moto pronta" é mensagem de **Utilidade**: no Brasil fica em torno de **R$ 0,04 a R$ 0,05 por mensagem** (tabela da Meta de 2026, cobrada em dólar no cartão). 100 motos por mês ≈ R$ 5.
- Responder o cliente quando ele escreve primeiro (até 24 h depois) não é cobrado.
- Um chip pré-pago para o número, se usarem um novo.

### Cuidados

- Só avisos da OS do próprio cliente (LGPD e regra da Meta). Nada de propaganda por esse modelo.
- O sistema reserva o envio antes de chamar a Meta: só um aviso pela API por OS a cada vez que a moto fica pronta. Se a Meta não responder a tempo, o aviso fica "sem confirmação" e não é reenviado sozinho; o dono confere no WhatsApp Business e usa "Liberar novo envio" na OS.
- Se der erro (token vencido, modelo não aprovado, número sem WhatsApp), a OS mostra o motivo e o botão que abre o WhatsApp continua funcionando.
- O código do envio fica em `src/lib/whatsapp/cloud.ts`. Versão da API: `v23.0` (dá para trocar com a variável `WHATSAPP_API_VERSION`).
