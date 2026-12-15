import { createClient } from "@supabase/supabase-js";
import "./style.css";

const url = import.meta.env.VITE_SUPABASE_URL;
const key = import.meta.env.VITE_SUPABASE_ANON_KEY;

export const configurado = Boolean(url && key);
export const supabase = configurado ? createClient(url, key) : null;

export const brl = (v) => Number(v || 0).toLocaleString("pt-BR", { style: "currency", currency: "BRL" });
export const esc = (s) =>
  String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
export const ymd = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const fromYmd = (s) => {
  const [y, m, d] = s.split("-").map(Number);
  return new Date(y, m - 1, d);
};
export const dataBr = (s) => fromYmd(s).toLocaleDateString("pt-BR");
export const longDate = (s) =>
  fromYmd(s).toLocaleDateString("pt-BR", { weekday: "long", day: "2-digit", month: "long", year: "numeric" });
export const horaCurta = (h) => String(h).slice(0, 5);
export const telefoneBr = (dg) => {
  const d = String(dg || "").replace(/\D/g, "");
  if (d.length === 11) return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
  if (d.length === 10) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return d;
};
export const mascaraTelefone = (v) => {
  const d = v.replace(/\D/g, "").slice(0, 11);
  if (d.length < 3) return d;
  if (d.length < 7) return `(${d.slice(0, 2)}) ${d.slice(2)}`;
  if (d.length < 11) return `(${d.slice(0, 2)}) ${d.slice(2, 6)}-${d.slice(6)}`;
  return `(${d.slice(0, 2)}) ${d.slice(2, 7)}-${d.slice(7)}`;
};

/** Hoje no fuso de Brasília, à meia-noite local. */
export function hojeBrasil() {
  const s = new Date().toLocaleDateString("en-CA", { timeZone: "America/Sao_Paulo" });
  return fromYmd(s);
}

/** A chave Pix foi preenchida de verdade? */
export const pixDefinido = (cfg) => cfg.chave_pix && !/a definir/i.test(cfg.chave_pix);

/** Configuração, áreas e sábados fechados, numa ida só. */
export async function carregarBase() {
  const [c, a, f] = await Promise.all([
    supabase.from("configuracao").select("*").eq("id", 1).single(),
    supabase.from("areas").select("*").eq("ativa", true).order("ordem"),
    supabase.from("sabados_fechados").select("data, motivo"),
  ]);
  const erro = c.error || a.error || f.error;
  if (erro) throw erro;
  const cfg = c.data;
  cfg.sinal_pct = Number(cfg.sinal_pct);
  return {
    cfg,
    areas: a.data,
    fechados: new Map(f.data.map((x) => [x.data, x.motivo])),
    precos: [
      { id: "adultos", name: "Adulto", note: "A partir de 11 anos", price: Number(cfg.preco_adulto) },
      { id: "meia", name: "Meia (criança)", note: "De 6 a 10 anos", price: Number(cfg.preco_meia) },
      { id: "criancas", name: "Criança pequena", note: "Até 5 anos não paga", price: Number(cfg.preco_crianca) },
    ],
  };
}

export function telaErro(msg) {
  document.body.innerHTML = `<div class="fatal"><img src="/logo.png" alt="" width="120" height="120" style="border-radius:50%">
  <h2 style="margin:20px 0 10px">Reservas indisponíveis no momento</h2><p>${esc(msg)}</p></div>`;
}

export const msgErro = (e) => {
  const m = e?.message || String(e);
  if (/fetch|network|Failed/i.test(m)) return "Sem conexão com o servidor. Confira sua internet e tente de novo.";
  return m;
};
