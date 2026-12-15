import {
  supabase, configurado, carregarBase, brl, esc, ymd, fromYmd, dataBr, hojeBrasil, telefoneBr, telaErro, msgErro,
} from "./common.js";

const app = document.getElementById("app");
const today = hojeBrasil();
let BASE, LISTA = [], repDate = "", verCanceladas = false, aviso = "";

const areaName = (id) => (id === "any" ? "Sem preferência" : BASE.areas.find((a) => a.id === id)?.nome || id);
const kpi = (l, v, n = "") => `<div class="kpi"><span>${l}</span><b>${v}</b>${n ? `<small>${n}</small>` : ""}</div>`;

function telaLogin(erro = "") {
  document.getElementById("who").textContent = "Painel de reservas";
  app.innerHTML = `<div class="login step"><p class="eyebrow">Administração</p><h2>Entrar no painel</h2>
  <p class="sub" style="text-transform:none">Área restrita da Juliatto. Use o e-mail e a senha cadastrados.</p>
  <form id="login" novalidate>
  <label for="email">E-mail</label><input id="email" type="email" autocomplete="username" required>
  <label for="senha">Senha</label><input id="senha" type="password" autocomplete="current-password" required>
  <div class="err" id="lerr">${esc(erro)}</div>
  <div class="nav"><span></span><button class="btn" id="entrar">Entrar</button></div></form></div>`;
}

async function carregarReservas() {
  const desde = new Date(today);
  desde.setDate(desde.getDate() - 90);
  const { data, error } = await supabase
    .from("reservas")
    .select("*")
    .gte("data", ymd(desde))
    .order("data").order("horario").order("nome");
  if (error) throw error;
  LISTA = data.map((r) => ({ ...r, total: Number(r.total), sinal: Number(r.sinal) }));
}

function proximosSabados(n) {
  const d = new Date(today);
  d.setDate(d.getDate() + ((6 - d.getDay() + 7) % 7));
  const out = [];
  for (let i = 0; i < n; i++, d.setDate(d.getDate() + 7)) out.push(ymd(d));
  return out;
}

function relatorio() {
  const ativas = LISTA.filter((r) => !r.cancelada);
  const dates = [...new Set([...LISTA.map((r) => r.data), ...proximosSabados(6)])].sort();
  if (repDate !== "all" && !dates.includes(repDate))
    repDate = ativas.map((r) => r.data).find((d) => fromYmd(d) >= today) || proximosSabados(1)[0];
  const doFiltro = (r) => repDate === "all" || r.data === repDate;
  const list = ativas.filter(doFiltro);
  const canceladas = LISTA.filter((r) => r.cancelada && doFiltro(r));
  const mostradas = verCanceladas ? [...list, ...canceladas] : list;
  const sum = (f) => list.reduce((t, r) => t + f(r), 0);
  const ocup = (area) => list.filter((r) => r.area === area).reduce((t, r) => t + r.pessoas, 0);
  const paid = list.filter((r) => r.pago), pend = list.filter((r) => !r.pago);
  const areas = repDate === "all" ? "" : BASE.areas.map((a) => kpi(a.nome, `${ocup(a.id)}/${a.capacidade}`, `${Math.max(0, a.capacidade - ocup(a.id))} lugares livres`)).join("");
  const fechado = repDate !== "all" && BASE.fechados.has(repDate);
  const quando = (r) => (repDate === "all" ? dataBr(r.data) + " " : "") + r.horario;
  const pessoasTxt = `${sum((r) => r.adultos)} adultos · ${sum((r) => r.meia)} meia · ${sum((r) => r.criancas)} até 5 anos`;

  app.innerHTML = `<div class="adminpage step">
  <div class="bar"><div><p class="eyebrow">Administração</p><h2>Relatório de reservas</h2></div>
  <div style="display:flex;gap:10px;flex-wrap:wrap"><button class="btn ghost sm" id="refresh">Atualizar</button><button class="btn ghost sm" id="sair">Sair</button></div></div>
  ${aviso ? `<div class="notice">${esc(aviso)}</div>` : ""}
  ${fechado ? `<div class="notice">Este sábado está marcado como <b>fechado</b> para reservas${BASE.fechados.get(repDate) ? ` (${esc(BASE.fechados.get(repDate))})` : ""}.</div>` : ""}
  <div class="rep-head"><label for="repDate">Sábado</label>
  <select id="repDate">${dates.map((d) => `<option value="${d}" ${d === repDate ? "selected" : ""}>${dataBr(d)}${fromYmd(d) < today ? " (passado)" : ""}</option>`).join("")}<option value="all" ${repDate === "all" ? "selected" : ""}>Todos os sábados</option></select>
  <button class="btn ghost" id="copyRep">Copiar relatório</button><button class="btn ghost" id="copyCsv">Copiar para planilha</button>
  <label class="chk"><input type="checkbox" id="verCanc" ${verCanceladas ? "checked" : ""}> Mostrar canceladas (${canceladas.length})</label></div>
  <div class="kpis">${kpi("Reservas", list.length)}${kpi("Pessoas", sum((r) => r.pessoas), pessoasTxt)}${areas}
  ${kpi("Valor total", brl(sum((r) => r.total)))}${kpi("Sinais recebidos", brl(sum((r) => (r.pago ? r.sinal : 0))), `${paid.length} confirmada(s)`)}${kpi("Sinais pendentes", brl(sum((r) => (r.pago ? 0 : r.sinal))), `${pend.length} aguardando`)}</div>
  ${mostradas.length ? `<div class="scroll"><table class="rep"><tr><td><b>Horário</b></td><td><b>Cliente</b></td><td><b>Área</b></td><td><b>Pessoas</b></td><td><b>Total</b></td><td><b>Sinal</b></td><td><b>Situação</b></td></tr>
  ${mostradas.map((r) => `<tr class="${r.cancelada ? "cancel" : ""}"><td>${quando(r)}</td>
  <td>${esc(r.nome)}<br><span class="small"><a href="https://wa.me/55${r.telefone}" target="_blank" rel="noopener">${telefoneBr(r.telefone)}</a> · ${r.codigo}${r.observacoes ? " · " + esc(r.observacoes) : ""}</span></td>
  <td>${esc(areaName(r.area))}${r.preferencia === "any" ? "*" : ""}</td><td>${r.pessoas}<br><span class="small">${r.adultos}A ${r.meia}M ${r.criancas}C</span></td><td>${brl(r.total)}</td><td>${brl(r.sinal)}</td>
  <td>${r.cancelada ? `<span class="small">Cancelada</span><br><button class="link" data-reativar="${r.id}">reativar</button>`
    : r.pago ? `<span class="ok">Confirmada</span><br><button class="link" data-unpay="${r.id}">desfazer</button>`
    : `<button class="btn ghost sm" data-pay="${r.id}">Marcar sinal pago</button><br><button class="link" data-cancel="${r.id}">cancelar</button>`}</td></tr>`).join("")}</table></div>`
    : `<p class="empty">Nenhuma reserva ${repDate === "all" ? "ainda" : "para este sábado ainda"}.</p>`}
  <p class="small">* cliente escolheu "sem preferência" e o sistema colocou na área com mais espaço. A = adultos, M = meia, C = até 5 anos.
  Reservas canceladas liberam os lugares e não entram nos totais. "Copiar relatório" gera um texto pronto para colar no WhatsApp; "Copiar para planilha" cola direto no Excel ou Google Planilhas.</p></div>`;

  app.dataset.text = [
    `*Relatório de reservas Juliatto Café Colonial*`,
    repDate === "all" ? "Todos os sábados" : `Sábado ${dataBr(repDate)}`,
    `Reservas: ${list.length} · Pessoas: ${sum((r) => r.pessoas)} (${sum((r) => r.adultos)} adultos, ${sum((r) => r.meia)} meia, ${sum((r) => r.criancas)} até 5 anos)`,
    ...(repDate === "all" ? [] : BASE.areas.map((a) => `${a.nome}: ${ocup(a.id)}/${a.capacidade} (${Math.max(0, a.capacidade - ocup(a.id))} livres)`)),
    `Valor total: ${brl(sum((r) => r.total))} · Sinais recebidos: ${brl(sum((r) => (r.pago ? r.sinal : 0)))} · Pendentes: ${brl(sum((r) => (r.pago ? 0 : r.sinal)))}`,
    "",
    ...list.map((r) => `${quando(r)} · ${r.nome} · ${telefoneBr(r.telefone)} · ${areaName(r.area)} · ${r.pessoas} pessoa(s) · ${r.pago ? "CONFIRMADA" : "aguardando sinal"}${r.observacoes ? " · Obs: " + r.observacoes : ""}`),
  ].join("\n");
  const n2 = (v) => v.toFixed(2).replace(".", ",");
  app.dataset.csv = [
    ["Data", "Horário", "Código", "Cliente", "Telefone", "Área", "Adultos", "Meia", "Até 5 anos", "Pessoas", "Total", "Sinal", "Situação", "Observações"].join("\t"),
    ...mostradas.map((r) => [dataBr(r.data), r.horario, r.codigo, r.nome, telefoneBr(r.telefone), areaName(r.area), r.adultos, r.meia, r.criancas, r.pessoas, n2(r.total), n2(r.sinal),
      r.cancelada ? "Cancelada" : r.pago ? "Confirmada" : "Aguardando sinal", r.observacoes.replace(/\s+/g, " ")].join("\t")),
  ].join("\n");
}

async function recarregar() {
  try {
    await carregarReservas();
    aviso = "";
  } catch (e) {
    aviso = "Não foi possível atualizar: " + msgErro(e);
  }
  relatorio();
}

async function mudar(id, campos) {
  const { error } = await supabase.from("reservas").update(campos).eq("id", id);
  if (error) aviso = "Não foi possível salvar: " + msgErro(error);
  await recarregar();
}

async function entrarNoPainel(session) {
  document.getElementById("who").textContent = session.user.email;
  const { data: ok, error } = await supabase.rpc("eh_admin");
  if (error || !ok) {
    app.innerHTML = `<div class="login"><h2>Sem permissão</h2><p class="sub" style="text-transform:none">Este usuário ainda não foi liberado como administrador. Veja o passo "Liberar o acesso da dona" no guia de configuração.</p>
    <div class="nav"><span></span><button class="btn ghost" id="sair">Sair</button></div></div>`;
    return;
  }
  try {
    BASE = await carregarBase();
  } catch (e) {
    telaErro(msgErro(e));
    return;
  }
  await recarregar();
}

document.addEventListener("submit", async (e) => {
  if (e.target.id !== "login") return;
  e.preventDefault();
  const email = document.getElementById("email").value.trim(), password = document.getElementById("senha").value;
  const btn = document.getElementById("entrar");
  btn.disabled = true;
  btn.textContent = "Entrando…";
  const { data, error } = await supabase.auth.signInWithPassword({ email, password });
  if (error) {
    btn.disabled = false;
    btn.textContent = "Entrar";
    document.getElementById("lerr").textContent = /invalid/i.test(error.message) ? "E-mail ou senha incorretos." : msgErro(error);
    return;
  }
  entrarNoPainel(data.session);
});

document.addEventListener("click", async (e) => {
  const t = e.target.closest("button");
  if (!t) return;
  if (t.id === "sair") {
    await supabase.auth.signOut();
    telaLogin();
  } else if (t.id === "refresh") {
    t.textContent = "Atualizando…";
    await recarregar();
  } else if (t.dataset.pay) mudar(t.dataset.pay, { pago: true, pago_em: new Date().toISOString() });
  else if (t.dataset.unpay) mudar(t.dataset.unpay, { pago: false, pago_em: null });
  else if (t.dataset.cancel) {
    const r = LISTA.find((x) => x.id === t.dataset.cancel);
    if (confirm(`Cancelar a reserva de ${r.nome} (${r.codigo})? Os ${r.pessoas} lugares voltam a ficar livres.`))
      mudar(r.id, { cancelada: true, cancelada_em: new Date().toISOString() });
  } else if (t.dataset.reativar) mudar(t.dataset.reativar, { cancelada: false, cancelada_em: null });
  else if (t.id === "copyRep" || t.id === "copyCsv") {
    const txt = t.id === "copyRep" ? app.dataset.text : app.dataset.csv, lbl = t.textContent;
    navigator.clipboard?.writeText(txt).then(
      () => { t.textContent = "Copiado!"; setTimeout(() => (t.textContent = lbl), 1500); },
      () => (t.textContent = "Não foi possível copiar"),
    );
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "repDate") { repDate = e.target.value; relatorio(); }
  if (e.target.id === "verCanc") { verCanceladas = e.target.checked; relatorio(); }
});

setInterval(() => { if (BASE && !document.hidden && document.getElementById("repDate")) recarregar(); }, 60000);

async function iniciar() {
  if (!configurado) {
    telaErro("O painel ainda não foi ligado ao banco de dados (faltam as variáveis VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY).");
    return;
  }
  const { data } = await supabase.auth.getSession();
  if (data.session) entrarNoPainel(data.session);
  else telaLogin();
}
iniciar();
