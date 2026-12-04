# Agenda de Reservas · Juliatto Café Colonial

Sistema de reservas online do Juliatto Café Colonial. O cliente escolhe o sábado, a área e o horário, informa quantas pessoas vão, e recebe o valor do **sinal de 20%** para pagar via Pix. A reserva só fica **confirmada** depois que a dona confere o pagamento no painel.

- **Página de reservas** (`/`): sábados das 12h às 17h, Salão (80 lugares) e Deck (90 lugares) ou "sem preferência", vagas livres atualizadas, adulto R$ 75, meia R$ 37,50 (6 a 10 anos), até 5 anos grátis, telefone obrigatório.
- **Painel da dona** (`/admin`): entrada com e-mail e senha, relatório por sábado (pessoas, ocupação por área, total, sinais pagos e pendentes), marcar sinal pago, cancelar reserva, copiar relatório para o WhatsApp ou para a planilha.

Tecnologia: site estático feito com [Vite](https://vite.dev), banco de dados e login no [Supabase](https://supabase.com), hospedagem na [Vercel](https://vercel.com).

👉 **Para colocar no ar, siga o [guia de configuração](docs/CONFIGURACAO.md).**

## Estrutura

| Caminho | O que é |
| --- | --- |
| `index.html`, `src/main.js` | Página de reservas do cliente |
| `admin.html`, `src/admin.js` | Painel da dona (relatório) |
| `src/common.js`, `src/style.css` | Funções e visual em comum |
| `src/pix.js` | Gera o "Pix copia e cola" e o QR Code com o valor do sinal |
| `supabase/schema.sql` | Tabelas, regras de acesso e funções do banco |
| `docs/CONFIGURACAO.md` | Passo a passo para Supabase e Vercel |

## Rodar no computador

```bash
npm install
cp .env.example .env.local   # e preencha com os dados do Supabase
npm run dev                  # abre em http://localhost:5173
npm test                     # testes do gerador de Pix
npm run build                # gera a pasta dist/
```
