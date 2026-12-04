# Guia de configuração

Este passo a passo coloca o sistema de reservas no ar. Leva uns 20 minutos e não precisa programar. Os dois serviços têm plano gratuito que atende bem um café com reservas aos sábados.

Você vai precisar de:

- uma conta no **GitHub** (onde já está este código);
- uma conta no **Supabase** (banco de dados e login do painel): https://supabase.com;
- uma conta na **Vercel** (hospedagem do site): https://vercel.com. Dá para entrar com a própria conta do GitHub.

---

## 1. Criar o banco de dados no Supabase

1. Entre em https://supabase.com/dashboard e clique em **New project**.
2. Dê um nome (por exemplo `juliatto-reservas`), crie uma senha forte para o banco (guarde em lugar seguro) e escolha a região **South America (São Paulo)**.
3. Espere o projeto terminar de criar (1 a 2 minutos).
4. No menu da esquerda, abra **SQL Editor** e clique em **New query**.
5. Abra o arquivo [`supabase/schema.sql`](../supabase/schema.sql) deste repositório, copie **todo** o conteúdo, cole no editor e clique em **Run**. Deve aparecer "Success. No rows returned".

Pronto: as tabelas, as regras de segurança e os valores (preços, áreas, horários) já estão criados.

> Se um dia o arquivo `schema.sql` for atualizado, é só rodar de novo do mesmo jeito. As reservas já feitas não são apagadas.

## 2. Bloquear cadastros de estranhos

O painel usa login com e-mail e senha. Só a dona (e quem você liberar) deve ter conta.

1. No Supabase, vá em **Authentication → Sign In / Providers** (em versões antigas: **Authentication → Providers → Email**).
2. Desligue **Allow new users to sign up** e salve.

Mesmo que alguém consiga criar uma conta, ela não vê nada: só usuários liberados no passo 4 enxergam as reservas.

## 3. Criar o usuário da dona

1. Vá em **Authentication → Users → Add user → Create new user**.
2. Coloque o e-mail da dona e uma senha. Marque **Auto Confirm User**.
3. Clique em **Create user**.

## 4. Liberar o acesso da dona ao painel

1. Volte ao **SQL Editor → New query**.
2. Cole o comando abaixo, trocando o e-mail pelo da dona, e clique em **Run**:

```sql
insert into public.admins (user_id)
select id from auth.users where email = 'email-da-dona@exemplo.com';
```

Deve aparecer "Success. 1 row affected". Repita para cada pessoa que puder ver o painel.

## 5. Preencher a chave Pix e o WhatsApp

1. Vá em **Table Editor → configuracao** e clique duas vezes nas células para editar:
   - **chave_pix**: a chave Pix da Juliatto. Celular no formato `+5554999999999`; CPF ou CNPJ só com números; e-mail ou chave aleatória do jeito que estão.
   - **nome_recebedor_pix**: o nome do titular da conta, sem acentos, até 25 letras (ex.: `Juliatto Cafe Colonial`).
   - **cidade_pix**: a cidade do titular, sem acentos, até 15 letras.
   - **whatsapp**: o número que recebe os comprovantes, só números, com 55 e DDD (ex.: `5554999999999`).
2. Clique em **Save**.

Com esses quatro campos preenchidos, o cliente vê um **QR Code e um "Pix copia e cola" já com o valor exato do sinal**. Enquanto a chave estiver como "a definir", a página avisa que a chave será enviada pelo WhatsApp.

Na mesma tabela dá para mudar, sem mexer no código:

| Campo | Para que serve | Valor inicial |
| --- | --- | --- |
| `preco_adulto` | Preço do adulto | 75,00 |
| `preco_meia` | Meia (6 a 10 anos) | 37,50 |
| `preco_crianca` | Até 5 anos | 0,00 |
| `sinal_pct` | Porcentagem do sinal | 20 |
| `horarios` | Horários de chegada | 12:00 a 17:00 |
| `meses_antecedencia` | Quantos meses à frente aparecem no calendário | 3 |
| `max_pessoas_reserva` | Maior grupo numa reserva só pelo site | 40 |

Os lugares de cada área ficam na tabela **areas** (coluna `capacidade`). Para fechar um sábado (feriado, evento, férias), adicione uma linha na tabela **sabados_fechados** com a data e, se quiser, o motivo.

## 6. Copiar as chaves de acesso

1. Vá em **Project Settings → API** (ou **Data API / API Keys**).
2. Copie dois valores:
   - **Project URL** (algo como `https://abcd1234.supabase.co`);
   - a chave **anon / public** (ou **publishable key**).

> A chave anon é pública por natureza (fica no site). **Nunca** use a chave `service_role` / `secret` no site.

## 7. Publicar na Vercel

1. Entre em https://vercel.com/new e escolha **Import Git Repository**.
2. Selecione o repositório `Agenda_Reservas_CafeColonial`. A Vercel reconhece sozinha que é um projeto **Vite**.
3. Antes de clicar em Deploy, abra **Environment Variables** e cadastre:

   | Name | Value |
   | --- | --- |
   | `VITE_SUPABASE_URL` | o Project URL do passo 6 |
   | `VITE_SUPABASE_ANON_KEY` | a chave anon do passo 6 |

4. Clique em **Deploy**. Em 1 minuto o site estará no ar, num endereço como `juliatto-reservas.vercel.app`.

Se você mudar as variáveis depois, vá em **Deployments → … → Redeploy** para valerem.

## 8. Testar

1. Abra o endereço da Vercel e faça uma reserva de teste.
2. Abra `seu-endereco.vercel.app/admin`, entre com o e-mail e a senha da dona e confira se a reserva aparece.
3. Clique em **Marcar sinal pago** e veja os totais mudarem. Depois **cancele** a reserva de teste para liberar os lugares.

O link para mandar aos clientes pelo WhatsApp é o endereço principal (sem `/admin`).

---

## Dia a dia da dona

- Cliente faz a reserva → aparece no painel como **aguardando sinal**, e os lugares já ficam guardados.
- Cliente manda o comprovante pelo WhatsApp → a dona confere e clica em **Marcar sinal pago**. A reserva fica **Confirmada**.
- Cliente que não pagou → a dona clica em **cancelar** e os lugares voltam a ficar livres no site.
- **Copiar relatório** gera um texto pronto para colar no WhatsApp; **Copiar para planilha** cola direto no Excel ou Google Planilhas.
- O painel se atualiza sozinho a cada minuto (ou no botão **Atualizar**).

## Dúvidas comuns

- **Esqueci a senha do painel:** no Supabase, vá em **Authentication → Users**, clique no usuário e use **Send password recovery** ou crie uma senha nova.
- **Quero um endereço próprio (ex.: reservas.juliatto.com.br):** na Vercel, **Settings → Domains → Add**, e siga as instruções para apontar o domínio.
- **O projeto do Supabase "dormiu":** no plano gratuito, projetos sem nenhum acesso por 7 dias são pausados. Com reservas toda semana isso não deve acontecer; se acontecer, basta clicar em **Restore** no painel do Supabase.

## Como o sistema protege os dados

- O cliente **não** consegue ler nem alterar a lista de reservas. O site só vê quantos lugares estão ocupados em cada área.
- Preço, sinal, sábado, horário, lotação e telefone são conferidos **no banco de dados**, não só na página. Ninguém consegue reservar por um valor diferente ou num dia fechado mexendo no navegador.
- Duas pessoas reservando ao mesmo tempo não conseguem pegar o mesmo lugar: o banco processa uma reserva por vez para cada sábado.
- No painel, a dona só altera a situação (pago / cancelada), nunca os valores.
