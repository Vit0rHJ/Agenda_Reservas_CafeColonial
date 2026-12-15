// Gera o "Pix copia e cola" (BR Code estático) com valor, no padrão do Banco Central.

const campo = (id, valor) => id + String(valor.length).padStart(2, "0") + valor;

// Remove acentos e caracteres fora do padrão aceito pelos bancos.
const limpar = (s, max) =>
  String(s || "")
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .replace(/[^A-Za-z0-9 .\-]/g, "")
    .trim()
    .slice(0, max);

export function crc16(str) {
  let crc = 0xffff;
  for (let i = 0; i < str.length; i++) {
    crc ^= str.charCodeAt(i) << 8;
    for (let b = 0; b < 8; b++) crc = crc & 0x8000 ? ((crc << 1) ^ 0x1021) & 0xffff : (crc << 1) & 0xffff;
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

/**
 * @param {object} o
 * @param {string} o.chave  chave Pix (CPF/CNPJ só números, e-mail, +55DDDnúmero ou aleatória)
 * @param {string} o.nome   nome de quem recebe
 * @param {string} o.cidade cidade de quem recebe
 * @param {number} o.valor  valor em reais
 * @param {string} [o.txid] identificador (o código da reserva)
 */
export function pixCopiaECola({ chave, nome, cidade, valor, txid }) {
  const conta = campo("00", "br.gov.bcb.pix") + campo("01", String(chave).trim());
  const id = (String(txid || "").replace(/[^A-Za-z0-9]/g, "").slice(0, 25)) || "***";
  const corpo =
    campo("00", "01") +
    campo("26", conta) +
    campo("52", "0000") +
    campo("53", "986") +
    (valor > 0 ? campo("54", Number(valor).toFixed(2)) : "") +
    campo("58", "BR") +
    campo("59", limpar(nome, 25) || "RECEBEDOR") +
    campo("60", limpar(cidade, 15) || "BRASIL") +
    campo("62", campo("05", id)) +
    "6304";
  return corpo + crc16(corpo);
}
