import QRCode from "qrcode";
import {
  supabase, configurado, carregarBase, brl, esc, ymd, fromYmd, longDate, hojeBrasil,
  mascaraTelefone, pixDefinido, telaErro, msgErro,
} from "./common.js";
import { pixCopiaECola } from "./pix.js";

let CFG, AREAS, FECHADOS, PRECOS;
const OCUP = new Map(); // "AAAA-MM-DD|area" -> lugares ocupados
const today = hojeBrasil();
const S = {
  step: 0, month: new Date(today.getFullYear(), today.getMonth(), 1), date: null, area: null, slot: null,
  qty: { adultos: 2, meia: 0, criancas: 0 }, name: "", phone: "", notes: "", done: null, busy: false, erro: "",
};
const STEPS = ["Data", "Área e horário", "Pessoas", "Seus dados", "Pagamento", "Pronto"];
const view = document.getElementById("view");

const people = () => PRECOS.reduce((a, p) => a + S.qty[p.id], 0);
const total = () => PRECOS.reduce((a, p) => a + S.qty[p.id] * p.price, 0);
const sinalDe = (v) => Math.round(v * CFG.sinal_pct) / 100;
const deposit = () => sinalDe(total());
const pct = () => String(CFG.sinal_pct).replace(".", ",");
const booked = (date, area) => OCUP.get(`${date}|${area}`) || 0;
const free = (date, area) =>
  area === "any"
    ? Math.max(0, ...AREAS.map((a) => free(date, a.id)))
    : Math.max(0, (AREAS.find((a) => a.id === area)?.capacidade || 0) - booked(date, area));
const areaName = (id) => (id === "any" ? "Sem preferência" : AREAS.find((a) => a.id === id)?.nome || id);
const maxMonth = () => new Date(today.getFullYear(), today.getMonth() + CFG.meses_antecedencia, 1);

async function carregarOcupacao(inicio, fim) {
  const { data, error } = await supabase.rpc("ocupacao", { p_inicio: ymd(inicio), p_fim: ymd(fim) });
  if (error) throw error;
  for (const k of [...OCUP.keys()]) {
    const d = k.split("|")[0];
    if (d >= ymd(inicio) && d <= ymd(fim)) OCUP.delete(k);
  }
  for (const r of data) OCUP.set(`${r.data}|${r.area}`, r.ocupados);
}
const carregarMes = (m) => carregarOcupacao(new Date(m.getFullYear(), m.getMonth(), 1), new Date(m.getFullYear(), m.getMonth() + 1, 0));
const carregarDia = (d) => carregarOcupacao(fromYmd(d), fromYmd(d));

function dots() {
  document.getElementById("dots").innerHTML = STEPS.map(
    (s, i) => `<i class="${i < S.step ? "done" : i === S.step ? "on" : ""}" title="${s}"></i>`,
  ).join("");
}
function bar() {
  const r = S.done, dash = "—";
  const date = r ? r.date : S.date, area = r ? r.area : S.area, slot = r ? r.slot : S.slot;
  const n = r ? r.people : S.step >= 2 ? people() : 0;
  const tot = r ? r.total : S.step >= 2 ? total() : 0;
  const dep = r ? r.deposit : sinalDe(tot);
  document.getElementById("side").innerHTML = `<h3>Sua reserva</h3><dl>
  <dt>Data</dt><dd>${date ? esc(fromYmd(date).toLocaleDateString("pt-BR", { weekday: "short", day: "2-digit", month: "2-digit" })) : dash}</dd>
  <dt>Área</dt><dd>${area ? esc(areaName(area)) : dash}</dd><dt>Horário</dt><dd>${slot || dash}</dd><dt>Pessoas</dt><dd>${n || dash}</dd></dl>
  <div class="sum"><div><span>Total</span><span>${tot ? brl(tot) : dash}</span></div><div><span>Sinal de ${pct()}%</span><strong>${tot ? brl(dep) : dash}</strong></div></div>
  <p>A reserva só é confirmada após o pagamento do sinal de ${pct()}%. O restante é pago no dia.</p>`;
}
function go(n) {
  S.step = n;
  S.erro = "";
  render();
  window.scrollTo({ top: 0, behavior: "smooth" });
}
const nav = (back, next, label = "Continuar", dis = false) =>
  `<div class="nav">${back ? `<button class="btn ghost" data-go="${S.step - 1}">Voltar</button>` : "<span></span>"}${
    next ? `<button class="btn" id="next" ${dis ? "disabled" : ""}>${label}</button>` : ""}</div>`;

function stepDate() {
  const m = S.month, first = new Date(m.getFullYear(), m.getMonth(), 1), days = new Date(m.getFullYear(), m.getMonth() + 1, 0).getDate();
  const minMonth = new Date(today.getFullYear(), today.getMonth(), 1);
  let cells = "";
  for (let i = 0; i < first.getDay(); i++) cells += "<b></b>";
  for (let d = 1; d <= days; d++) {
    const dt = new Date(m.getFullYear(), m.getMonth(), d), k = ymd(dt);
    const sat = dt.getDay() === 6 && dt > today; // comprovante até 1 dia antes: não reserva no próprio sábado
    const fechado = sat && FECHADOS.has(k);
    const ok = sat && !fechado && free(k, "any") > 0;
    const motivo = fechado ? FECHADOS.get(k) || "Fechado" : "Lotado";
    cells += `<button ${sat && !ok ? `disabled tabindex=-1 title="${esc(motivo)}" aria-label="Sábado ${d}, ${esc(motivo.toLowerCase())}"` : ok ? `class="sat${S.date === k ? " sel" : ""}" data-date="${k}" aria-label="Sábado ${d}"` : "disabled tabindex=-1"}>${d}</button>`;
  }
  return `<div class="step"><h2>Quando quer nos visitar?</h2><p class="sub">Atendemos com reserva somente aos sábados, com chegada das 12h às 16h30.</p>
  <div class="cal-head"><button class="btn ghost" id="prev" ${m <= minMonth ? "disabled" : ""} aria-label="Mês anterior">‹</button>
  <b>${m.toLocaleDateString("pt-BR", { month: "long", year: "numeric" })}</b>
  <button class="btn ghost" id="nextM" ${m >= maxMonth() ? "disabled" : ""} aria-label="Próximo mês">›</button></div>
  <div class="grid">${["Dom", "Seg", "Ter", "Qua", "Qui", "Sex", "Sáb"].map((d) => `<span>${d}</span>`).join("")}${cells}</div>
  <div class="legend"><span><i></i>Sábado com reserva</span><span><i class="off"></i>Fechado ou lotado</span></div>
  ${S.erro ? `<div class="err">${esc(S.erro)}</div>` : ""}</div>`;
}
function stepSlot() {
  const opts = [...AREAS.map((a) => ({ id: a.id, name: a.nome, cap: a.capacidade })), { id: "any", name: "Sem preferência", note: "Escolhemos a área com mais espaço" }];
  return `<div class="step"><h2>Área e horário</h2><p class="sub">${esc(longDate(S.date))}</p>
  <p><b>Onde prefere ficar?</b></p>
  <div class="slots">${opts.map((a) => {
    const left = free(S.date, a.id), full = left <= 0;
    return `<button class="slot${S.area === a.id ? " sel" : ""}" data-area="${a.id}" ${full ? "disabled" : ""}><b>${esc(a.name)}</b><small>${a.id === "any" ? a.note : full ? "Lotado" : `${left} de ${a.cap} lugares livres`}</small></button>`;
  }).join("")}</div>
  <p style="margin-top:22px"><b>Horário de chegada</b></p>
  <div class="slots">${CFG.horarios.map((s) => `<button class="slot${S.slot === s ? " sel" : ""}" data-slot="${s}"><b>${s}</b></button>`).join("")}</div>
  ${S.erro ? `<div class="err">${esc(S.erro)}</div>` : ""}
  ${nav(true, true, "Continuar", !S.slot || !S.area)}</div>`;
}
function stepPeople() {
  const left = free(S.date, S.area), n = people(), over = n > left, grande = n > CFG.max_pessoas_reserva;
  return `<div class="step"><h2>Quantas pessoas?</h2><p class="sub">${esc(fromYmd(S.date).toLocaleDateString("pt-BR"))} às ${S.slot} · ${esc(areaName(S.area))} · ${left} lugares livres</p>
  ${PRECOS.map((p) => `<div class="row"><div><b>${p.name}</b><small>${p.note}</small><span class="price">${p.price ? brl(p.price) : "Grátis"}</span></div>
  <div class="qty"><button data-q="${p.id}" data-d="-1" aria-label="Menos ${p.name}">−</button><output>${S.qty[p.id]}</output><button data-q="${p.id}" data-d="1" aria-label="Mais ${p.name}">+</button></div></div>`).join("")}
  <div class="err">${over ? `Só restam ${left} lugares ${S.area === "any" ? "numa mesma área" : "nesta área"}. Volte e escolha outra área ou outro sábado.` : grande ? `Para grupos com mais de ${CFG.max_pessoas_reserva} pessoas, fale com a gente pelo WhatsApp.` : S.qty.adultos < 1 ? "A reserva precisa de pelo menos 1 adulto." : ""}</div>
  ${nav(true, true, "Continuar", over || grande || S.qty.adultos < 1)}</div>`;
}
function stepData() {
  return `<div class="step"><h2>Em nome de quem?</h2><p class="sub">É o nome que vamos procurar na lista quando você chegar.</p>
  <form id="f" novalidate>
  <label for="name">Nome completo</label><input id="name" autocomplete="name" maxlength="120" value="${esc(S.name)}" required>
  <label for="phone">Telefone para contato (WhatsApp)</label><input id="phone" type="tel" inputmode="tel" autocomplete="tel" placeholder="(54) 99999-9999" maxlength="16" value="${esc(S.phone)}" required>
  <label for="notes">Observações <span class="opt">(aniversário, restrição alimentar, cadeirinha…)</span></label><textarea id="notes" rows="3" maxlength="500">${esc(S.notes)}</textarea>
  <div class="err" id="ferr"></div>
  <div class="nav"><button type="button" class="btn ghost" data-go="2">Voltar</button><button class="btn">Ver pagamento</button></div></form></div>`;
}
function summary() {
  return `<table>${PRECOS.filter((p) => S.qty[p.id]).map((p) => `<tr><td>${S.qty[p.id]} × ${p.name} (${p.price ? brl(p.price) : "grátis"})</td><td>${brl(S.qty[p.id] * p.price)}</td></tr>`).join("")}
  <tr class="total"><td>Total da reserva</td><td>${brl(total())}</td></tr></table>`;
}
const prevDay = (s) => { const d = fromYmd(s); d.setDate(d.getDate() - 1); return d.toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "2-digit" }); };
function stepPay() {
  return `<div class="step"><h2>Pagamento do sinal</h2><p class="sub">${esc(longDate(S.date))}, às ${S.slot} · ${esc(areaName(S.area))}</p>
  <div class="notice"><b>Importante:</b> sua reserva só é confirmada após o pagamento de ${pct()}% do valor total. Sem o sinal, o horário não fica garantido.</div>
  ${summary()}
  <div class="deposit"><small>Sinal de ${pct()}% para confirmar</small><span class="big">${brl(deposit())}</span>
  <small>Restante de ${brl(total() - deposit())} pago no dia, no café.</small></div>
  <p class="small">Ao finalizar, guardamos seu lugar e mostramos o QR Code do Pix já com o valor do sinal.</p>
  <div class="notice" style="margin-top:20px"><ul>
  <li><b>Envie o comprovante até 1 dia antes da reserva</b> (até ${esc(prevDay(S.date))}) para que ela seja efetivada.</li>
  <li><b>Em caso de desistência</b>, o valor do sinal fica como crédito para consumo posterior. Não devolvemos o valor.</li>
  <li>Tolerância de atraso de 20 minutos. Depois disso o espaço é cedido a outro cliente.</li></ul></div>
  <label class="agree"><input type="checkbox" id="agree" ${S.agree ? "checked" : ""}><span>Li e concordo com a <a href="#forma-de-atendimento">forma de atendimento</a> e as regras acima.</span></label>
  ${S.erro ? `<div class="err">${esc(S.erro)}</div>` : ""}
  ${nav(true, true, S.busy ? "Enviando…" : "Finalizar reserva", S.busy || !S.agree)}</div>`;
}
function stepDone() {
  const r = S.done;
  const msg = `Olá! Fiz a reserva ${r.code} no Juliatto Café Colonial para ${fromYmd(r.date).toLocaleDateString("pt-BR")} às ${r.slot}, no ${areaName(r.area)}, ${r.people} pessoa(s), em nome de ${r.name}. Segue o comprovante do sinal de ${brl(r.deposit)}.`;
  const wa = `https://wa.me/${String(CFG.whatsapp || "").replace(/\D/g, "")}?text=${encodeURIComponent(msg)}`;
  const temPix = pixDefinido(CFG);
  const qr = temPix && CFG.nome_recebedor_pix && CFG.cidade_pix;
  const payload = qr ? pixCopiaECola({ chave: CFG.chave_pix, nome: CFG.nome_recebedor_pix, cidade: CFG.cidade_pix, valor: r.deposit, txid: r.code }) : "";
  return `<div class="step"><span class="status">Aguardando pagamento do sinal</span>
  <h2 style="margin-top:14px">Reserva recebida, ${esc(r.name.split(" ")[0])}!</h2>
  <p class="sub" style="text-transform:none">Código da reserva</p><div class="code">${r.code}</div>
  <div class="deposit"><small>Pague o sinal de ${pct()}% para confirmar</small><span class="big">${brl(r.deposit)}</span>
  <small>${esc(longDate(r.date))}, às ${r.slot} · ${esc(areaName(r.area))}${r.pref === "any" ? " (sem preferência)" : ""} · ${r.people} pessoa(s) · total ${brl(r.total)}</small></div>
  ${temPix ? `<p><b>Pague com Pix</b></p>
  ${qr ? `<div class="qr"><canvas id="qr" aria-label="QR Code do Pix"></canvas><div class="pix"><code>${esc(payload)}</code><button class="btn ghost" data-copy="${esc(payload)}">Copiar Pix copia e cola</button></div></div>` : ""}
  <div class="pix"><span class="small">Chave Pix:</span> <code>${esc(CFG.chave_pix)}</code><button class="btn ghost" data-copy="${esc(CFG.chave_pix)}">Copiar chave</button></div>` : ""}
  <div class="notice" style="margin-top:20px">${temPix ? `Faça o Pix de <b>${brl(r.deposit)}</b>` : "Vamos te enviar a chave Pix pelo WhatsApp. Pague o sinal"} e <b>envie o comprovante pelo WhatsApp até ${esc(prevDay(r.date))}</b>, 1 dia antes da reserva. Assim que o pagamento for conferido, sua reserva passa para <b>confirmada</b>. Em caso de desistência, o valor fica para consumo posterior e não é devolvido.</div>
  <div class="nav"><button class="btn ghost" id="again">Nova reserva</button><a class="btn" href="${wa}" target="_blank" rel="noopener">Enviar comprovante no WhatsApp</a></div></div>`;
}
function render() {
  dots();
  bar();
  view.innerHTML = [stepDate, stepSlot, stepPeople, stepData, stepPay, stepDone][S.step]();
  const c = document.getElementById("qr");
  if (c) QRCode.toCanvas(c, c.nextElementSibling.querySelector("code").textContent, { width: 180, margin: 0 }).catch(() => c.remove());
}

async function atualizar(fn) {
  try {
    await fn();
    S.erro = "";
  } catch (e) {
    S.erro = msgErro(e);
  }
  render();
}

async function finalizar() {
  if (S.busy) return;
  S.busy = true;
  S.erro = "";
  render();
  const { data, error } = await supabase.rpc("criar_reserva", {
    p_data: S.date, p_area: S.area, p_horario: S.slot,
    p_adultos: S.qty.adultos, p_meia: S.qty.meia, p_criancas: S.qty.criancas,
    p_nome: S.name, p_telefone: S.phone, p_observacoes: S.notes,
  });
  S.busy = false;
  if (error) {
    const msg = msgErro(error);
    if (/lugares|lotad/i.test(msg)) {
      await carregarDia(S.date).catch(() => {});
      S.step = 1;
      S.erro = msg;
      render();
    } else {
      S.erro = msg;
      render();
    }
    return;
  }
  const r = Array.isArray(data) ? data[0] : data;
  S.done = {
    code: r.codigo, date: S.date, area: r.area, pref: S.area, slot: S.slot, people: people(), name: S.name,
    total: Number(r.total), deposit: Number(r.sinal),
  };
  carregarDia(S.date).catch(() => {});
  go(5);
}

document.addEventListener("click", (e) => {
  const t = e.target.closest("button,a");
  if (!t || !CFG) return;
  if (t.dataset.date) {
    S.date = t.dataset.date;
    S.slot = null;
    S.area = null;
    go(1);
    atualizar(() => carregarDia(S.date));
  } else if (t.id === "prev" || t.id === "nextM") {
    S.month = new Date(S.month.getFullYear(), S.month.getMonth() + (t.id === "prev" ? -1 : 1), 1);
    render();
    atualizar(() => carregarMes(S.month));
  } else if (t.dataset.slot) {
    S.slot = t.dataset.slot;
    render();
  } else if (t.dataset.area) {
    S.area = t.dataset.area;
    S.erro = "";
    render();
  } else if (t.dataset.q) {
    S.qty[t.dataset.q] = Math.max(0, S.qty[t.dataset.q] + Number(t.dataset.d));
    render();
  } else if (t.dataset.go) {
    go(Number(t.dataset.go));
  } else if (t.dataset.copy) {
    const lbl = t.textContent;
    navigator.clipboard?.writeText(t.dataset.copy).then(
      () => { t.textContent = "Copiado!"; setTimeout(() => (t.textContent = lbl), 1500); },
      () => (t.textContent = "Selecione e copie"),
    );
  } else if (t.id === "again") {
    Object.assign(S, { agree: false, date: null, area: null, slot: null, qty: { adultos: 2, meia: 0, criancas: 0 }, done: null });
    go(0);
    atualizar(() => carregarMes(S.month));
  } else if (t.id === "next") {
    if (S.step === 4) finalizar();
    else go(S.step + 1);
  }
});
document.addEventListener("change", (e) => {
  if (e.target.id === "agree") { S.agree = e.target.checked; const n = document.getElementById("next"); if (n) n.disabled = S.busy || !S.agree; }
});
document.addEventListener("input", (e) => {
  if (e.target.id === "phone") e.target.value = mascaraTelefone(e.target.value);
});
document.addEventListener("submit", (e) => {
  e.preventDefault();
  const v = (id) => document.getElementById(id).value.trim();
  S.name = v("name").replace(/\s+/g, " ");
  S.phone = v("phone");
  S.notes = v("notes");
  const dg = S.phone.replace(/\D/g, "");
  const err = S.name.length < 3 ? "Informe seu nome completo." : dg.length < 10 || dg.length > 11 ? "Informe um telefone com DDD, por exemplo (54) 99999-9999." : "";
  if (err) {
    document.getElementById("ferr").textContent = err;
    return;
  }
  go(4);
});

// Vagas "ao vivo": recarrega a ocupação a cada 30 s enquanto o cliente escolhe.
setInterval(() => {
  if (!CFG || document.hidden) return;
  if (S.step === 0) atualizar(() => carregarMes(S.month));
  else if (S.step === 1 || S.step === 2) atualizar(() => carregarDia(S.date));
}, 30000);

async function iniciar() {
  if (!configurado) {
    telaErro("O sistema ainda não foi ligado ao banco de dados (faltam as variáveis VITE_SUPABASE_URL e VITE_SUPABASE_ANON_KEY).");
    return;
  }
  try {
    ({ cfg: CFG, areas: AREAS, fechados: FECHADOS, precos: PRECOS } = await carregarBase());
    await carregarMes(S.month);
  } catch (e) {
    telaErro(msgErro(e));
    return;
  }
  document.getElementById("infoSinal").textContent = `Sinal de ${pct()}%`;
  // QR Code do Pix (sem valor) no quadro "Para reservas"
  const box = document.getElementById("boxQr");
  if (box && pixDefinido(CFG) && CFG.nome_recebedor_pix && CFG.cidade_pix) {
    const code = pixCopiaECola({ chave: CFG.chave_pix, nome: CFG.nome_recebedor_pix, cidade: CFG.cidade_pix });
    box.innerHTML = `<canvas aria-label="QR Code do Pix"></canvas><div><p class="small">Aponte a câmera do app do banco e digite o valor do sinal. Ao finalizar a reserva, o QR Code já vem com o valor certo.</p><button class="btn ghost" data-copy="${esc(code)}">Copiar Pix copia e cola</button></div>`;
    QRCode.toCanvas(box.querySelector("canvas"), code, { width: 160, margin: 0 }).then(() => (box.hidden = false)).catch(() => {});
  }
  document.getElementById("infoAreas").textContent = AREAS.map((a) => `${a.capacidade} lugares no ${a.nome.toLowerCase()}`).join(", ").replace(/, ([^,]*)$/, " e $1");
  // Se o mês atual não tem mais sábados livres, já abre no próximo.
  const temLivre = (m) => {
    for (let d = new Date(m); d.getMonth() === m.getMonth(); d.setDate(d.getDate() + 1))
      if (d.getDay() === 6 && d > today && !FECHADOS.has(ymd(d)) && free(ymd(d), "any") > 0) return true;
    return false;
  };
  if (!temLivre(S.month) && S.month < maxMonth()) {
    S.month = new Date(S.month.getFullYear(), S.month.getMonth() + 1, 1);
    await carregarMes(S.month).catch(() => {});
  }
  render();
}
iniciar();
