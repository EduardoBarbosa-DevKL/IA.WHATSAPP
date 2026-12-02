# Lista de Espera Inteligente

Sistema para barbearias, salões e clínicas em que o cliente **agenda, pede aviso de um horário ocupado e cancela pelo WhatsApp**, sem digitar nada. Quando um horário vaga, **só quem pediu aquele horário** é avisado, e o **primeiro que responde SIM** fica com a vaga.

**Demo:** https://ia-whatsapp-seven.vercel.app


![Tela inicial](docs/tela.inicial.png)
![Tela Login](docs/login.png)
![Painel sem horários](docs/sem.ninguem.png)
![Primeiras mensagens](docs/primeirasmensagens.jpeg)
![Dias disponíveis para agendamentos](docs/mostrandodiasdeagendar.jpeg)
![Horários disponíveis para agendamentos](docs/mostrandohorariosdeagendar.jpeg)
![Agendamento via whatsapp](docs/quandoagendoua1vez.jpeg)
![Lista recebida via whatsapp](docs/mostrandoalista.jpeg)
![Resultado agendamento painel](docs/quando.entra.1cliente.png)
![Mensagem pedindo para avisar se um horário vagar](docs/mensagensdequandopediupravagar.jpeg)
![Mostrando horários ocupados para pedir para avisa se vagar](docs/quandopediupraavisar.jpeg)
![Mensagem confirmando que vai avisar se vagar](docs/mensagemconfirmandoquevaiavisar.jpeg)
![Entrando no sistema quando concluiu que deseja o horario ocupado se vagar, via whatsapp](docs/quandopediupraseravisado.png)
![Cancelando horario via whatsapp](docs/cancelandohorario.jpeg)
![Após cancelar, mostrando que enviou a mensagem de vaga](docs/mostrandoquandovagou.jpeg)
![Quando entrou no sistema após confirmar horário vago, o que estava agendado antes some, o que estava esperando é confirmado e sobe para agenda, não aparenda pois os números são iguais para testes.](docs/quandofoiavisadoeconfirmou.png)
![Pedindo para falar com atendente](docs/falarcomatendente.jpeg)
![Mensagem no painel quando cliente quer falar com o atendente, botão "resolvido" que quando clicado, some o aviso de suporte do painel e "abrir whatsapp" que leva diretamente para o número de quem precisa de suporte.](docs/pediuajuda.png)
![Configurações](docs/lista1config.png)
![Configurações segunda parte](docs/lista2config.png)
![Configurações terceira parte](docs/lista3config.png)
![Mostando que os horários são editáveis nas configurações](docs/editandohorarios.png)
![Mostrando setas que fazem editáveis as variáveis](docs/mostrandoquedademudar.png)
![Fusos horários presentes nas configurações](docs/fusoshorarios.png)
![Mostrando que as configurações conseguem ser salvas](docs/configssalvas.png)


---

## O problema

Horário cancelado em cima da hora vira horário vazio e prejuízo para o estabelecimento. Uma fila de espera geral avisa gente que nem pode naquele horário. Aqui, cada pedido de aviso é **para um horário específico**, e só essas pessoas são chamadas quando ele vaga.

---

## Como funciona

### Para o cliente (WhatsApp)

O cliente manda qualquer mensagem e recebe um menu em lista:

| Opção | O que faz |
|---|---|
| **Agendar horário** | Escolhe o dia (só dias em que o estabelecimento abre) e um horário livre, confirma, e o agendamento é criado |
| **Ser avisado** | Escolhe um horário **ocupado** e pede para ser avisado se ele vagar |
| **Meus horários** | Lista os próprios horários futuros e permite cancelar, com confirmação |
| **Falar c/ atendente** | Registra um pedido de ajuda que aparece no painel do dono |

Quando alguém cancela um horário, todos que pediram aviso dele recebem uma mensagem. O **primeiro que responde SIM** fica com o horário (a disputa é resolvida no banco, de forma atômica). Quem responde depois é avisado de que a vaga já foi preenchida.

### Para o dono (painel web)

- **Agenda:** horários marcados, com opção de cancelar (quem estava esperando é avisado).
- **Lista de espera por horário:** quem pediu aviso de qual horário, e quem conseguiu o horário nas últimas 24 horas. Atualiza sozinha a cada 5 segundos.
- **Pedidos de ajuda:** clientes que pediram atendimento humano, com link direto para abrir a conversa no WhatsApp e botão para marcar como resolvido.
- **Configurações** (somente proprietário): dias e horários de funcionamento, duração do atendimento, limite de horários e de pedidos de aviso por cliente, quantos dias à frente a agenda aceita e fuso horário. O bot passa a usar os novos valores na hora.

---

## Fluxo completo

1. O cliente toca em **Agendar horário**, escolhe dia e horário, e confirma. O agendamento aparece na Agenda do painel.
2. Outro cliente toca em **Ser avisado**, escolhe aquele horário ocupado e confirma o pedido.
3. O primeiro cliente cancela em **Meus horários** (ou o dono cancela pela Agenda).
4. O sistema cancela o agendamento e reserva o horário por alguns minutos (padrão de 15), avisando no WhatsApp quem pediu.
5. O segundo cliente responde **SIM**. Ele fica com o horário, que volta à Agenda como um novo agendamento.

---

## Funcionalidades implementadas

- Menu interativo no WhatsApp (listas e botões) com agendamento, pedido de aviso, cancelamento e atendimento humano.
- Horários livres calculados a partir do expediente do estabelecimento, da duração do atendimento e do que já está ocupado ou reservado.
- Cada estabelecimento define os próprios dias, horários, duração, limites, janela de dias e fuso horário, sem alterar código.
- Cancelamento atômico: um clique duplo não gera dois avisos.
- Confirmação por SIM atômica: só o primeiro vence.
- Limite de horários marcados e de pedidos de aviso por telefone, configurável por estabelecimento.
- Painel com Agenda, lista de espera, pedidos de ajuda e tela de configurações.
- Login com e-mail e senha, perfis de proprietário e equipe, e recuperação de senha por e-mail.
- Isolamento entre estabelecimentos (multi-tenant): cada um só vê os próprios dados.
- Testes automatizados e deploy contínuo na Vercel.

---

## Stack

| Tecnologia | Uso |
|---|---|
| **Next.js 14** (App Router), **React 18**, **TypeScript** | Painel web e API no mesmo projeto |
| **Tailwind CSS** | Estilo |
| **Prisma 5** + **PostgreSQL** (Supabase) | Banco de dados, consultas e transações |
| **NextAuth v5** + **bcryptjs** | Login e hash de senha |
| **Zod** | Validação dos dados que chegam nas APIs |
| **WhatsApp Cloud API** (Meta, Graph v21.0) | Receber mensagens (webhook) e enviar menus, listas e avisos |
| **Resend** | E-mail de recuperação de senha |
| **Vitest** | Testes automatizados |
| **Vercel** | Hospedagem e deploy |

---

## Estrutura do projeto

```
app/
  (painel)/dashboard/       painel: agenda, lista de espera, pedidos de ajuda
  (painel)/configuracoes/   tela de configurações (somente proprietário)
  api/whatsapp/webhook/     recebe as mensagens da Meta
  api/appointments/         agenda: listar e cancelar
  api/queue/                lista de espera
  api/help/                 pedidos de ajuda
  api/settings/             configurações do estabelecimento
  api/password/             recuperação de senha
components/                 interface do painel
lib/
  conversation.ts           roteador do menu do WhatsApp
  appointments.ts           cancelamento atômico e avisos
  queue.ts                  confirmação por SIM e regras da lista de espera
  queue-view.ts             o que o painel mostra na lista de espera
  settings.ts               leitura das configurações
  help.ts                   pedidos de ajuda
  whatsapp.ts               integração com a WhatsApp Cloud API
  auth.ts, rate-limit.ts    autenticação e limite de tentativas
prisma/                     schema e seed
scripts/                    utilitários de desenvolvimento (seeds e testes de envio)
tests/                      testes automatizados
```

---

## Decisões técnicas

- **Confirmação concorrente resolvida no banco.** Quando dois clientes respondem SIM ao mesmo tempo, o `updateMany` condicional deixa só o primeiro reservar o horário. A garantia vem do banco, não da aplicação. Se criar o agendamento falhar, o horário é devolvido.
- **Cancelamento atômico.** O cancelamento só vale se o agendamento ainda estiver ativo, dentro de uma transação. Duas requisições simultâneas criam um único horário liberado e enviam os avisos uma única vez.
- **Menu sem estado no banco.** Cada opção carrega a escolha no próprio identificador (por exemplo, `avisar:dia:2026-12-03`), então o bot sabe em que etapa o cliente está sem guardar nada.
- **Fuso horário por estabelecimento.** Os horários de funcionamento valem no fuso do próprio estabelecimento, e o banco guarda os instantes em UTC.
- **Isolamento multi-tenant.** O estabelecimento vem sempre da sessão do usuário ou do número do WhatsApp que recebeu a mensagem, nunca do corpo da requisição.
- **Reserva do horário liberado.** Um horário só fica "reservado" na lista de livres se alguém foi realmente avisado dele. Sem interessados, ele volta para a lista de livres na hora.

---

## Modelo de dados

`Establishment` (o estabelecimento e suas configurações), `Staff` (usuários do painel), `BusinessHours` (expediente por dia da semana), `Service`, `Appointment` (agendamentos), `QueueEntry` (pedidos de aviso e entradas da lista de espera), `Slot` e `SlotOffer` (horário liberado e quem foi avisado), `HelpRequest` (pedidos de ajuda), `PasswordResetToken` e `RateLimit`.

---

## Segurança

- Assinatura `X-Hub-Signature-256` do webhook validada (HMAC-SHA256, comparação em tempo constante).
- Senhas com hash (bcrypt); no login, uma comparação com hash falso quando o e-mail não existe, para o tempo de resposta não revelar quais e-mails estão cadastrados.
- Limite de tentativas no login, na recuperação de senha e em ações do painel.
- Token de recuperação de senha guardado apenas como hash, com validade.
- Cada rota do painel exige sessão e usa o estabelecimento do usuário logado. A tela de configurações é restrita ao proprietário.
- Segredos somente em variáveis de ambiente (o `.env` está no `.gitignore`).

---

## Testes

```bash
npm test
```

Testes automatizados com Vitest (Prisma e WhatsApp simulados), cobrindo a lista de espera, a confirmação por SIM, o cancelamento (incluindo clique duplo e corrida entre requisições) e a regra do que o painel exibe.

---

## Como rodar localmente

```bash
git clone https://github.com/EduardoBarbosa-DevKL/IA.WHATSAPP.git
cd IA.WHATSAPP
npm install
cp .env.example .env        # no Windows: copy .env.example .env
# preencha o .env (veja a tabela abaixo)
npx prisma db push          # cria as tabelas
npx prisma db seed          # cria um estabelecimento e um usuário de teste (veja prisma/seed.ts)
npm run dev                 # http://localhost:3000
```

Scripts úteis em `scripts/`: `seed-horarios.js` (horários de funcionamento), `seed-agenda.js` (agenda de teste, usa `TEST_PHONE`), `test-send.js` e `test-buttons.js` (testam o envio pelo WhatsApp).

### Variáveis de ambiente

| Variável | Uso |
|---|---|
| `DATABASE_URL` | PostgreSQL (no Supabase, pooler na porta 6543 com `?pgbouncer=true`) |
| `DIRECT_URL` | PostgreSQL, conexão usada pelo Prisma para criar tabelas (porta 5432) |
| `NEXTAUTH_SECRET` | Segredo das sessões |
| `NEXTAUTH_URL` | URL da aplicação |
| `WHATSAPP_TOKEN` | Token de acesso da WhatsApp Cloud API |
| `WHATSAPP_PHONE_NUMBER_ID` | ID do número do WhatsApp (usado pelos scripts) |
| `WHATSAPP_VERIFY_TOKEN` | Texto combinado com a Meta na verificação do webhook |
| `WHATSAPP_APP_SECRET` | App Secret, para validar a assinatura do webhook |
| `RESEND_API_KEY`, `EMAIL_FROM`, `APP_URL` | E-mail de recuperação de senha |
| `CRON_SECRET` | Protege a rota de cron |
| `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` | Cliente Supabase do navegador (o painel atual usa atualização por polling) |
| `TEST_PHONE` | Telefone de teste usado pelos scripts |

---

## Configurando o WhatsApp (Meta)

1. Crie um app na Meta com o produto **WhatsApp** e anote o **Phone number ID**.
2. Grave esse ID no campo `whatsappPhoneId` do estabelecimento (o `prisma/seed.ts` mostra como). É por ele que o webhook descobre de qual estabelecimento é a mensagem.
3. Em **Configuração do webhook**, use a URL `https://SEU-DOMINIO/api/whatsapp/webhook`, o mesmo valor de `WHATSAPP_VERIFY_TOKEN` e assine o campo `messages`.
4. Para uso contínuo, gere um **token de usuário do sistema** (não expira). O token temporário do painel de testes expira em poucas horas.
5. Com o número de **teste** da Meta, só é possível enviar para números cadastrados na lista de destinatários.

---

## Limitações conhecidas

- O número de teste da Meta não entrega mensagens para números do Brasil (erro `130497`). Para o Brasil é preciso um número real com empresa verificada.
- Avisos enviados fora da janela de 24 horas do WhatsApp exigem templates aprovados pela Meta. A função de envio de template existe, mas ainda não é usada.
- Todo agendamento usa a duração padrão do estabelecimento. O cadastro de serviços existe no banco, mas o bot ainda não pergunta o serviço.
- As listas do WhatsApp mostram no máximo 10 opções; um dia com mais de 10 horários livres exibe os 10 primeiros.
- Não há antecedência mínima para o cliente cancelar um horário.
- As tabelas são criadas com `prisma db push`; ainda não há migrations versionadas.
- Código do modelo inicial (fila geral) ainda existe (`notifyNext`, `/api/slots`, `/api/queue/call-next` e a rota de cron que expira chamadas pendentes), mas não está ligado ao painel nem ao bot.

---

## Próximos passos

- **Serviços com duração própria**: o cliente escolhe o serviço (cabelo, barba, cabelo e barba, bigode, sobrancelha, entre outros) e os horários livres passam a depender da duração de cada um, porque nem todo atendimento leva o mesmo tempo.
- Número de WhatsApp de produção com empresa verificada e templates aprovados para avisos fora da janela de 24 horas.
- Migrations versionadas.
- Testes de ponta a ponta do fluxo de agendamento.

---

## Autores

Projeto desenvolvido em dupla.

<!-- Mantenha aqui a divisão de autoria que já existia no README anterior. -->