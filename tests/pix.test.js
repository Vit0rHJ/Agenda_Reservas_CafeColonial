import { test } from "node:test";
import assert from "node:assert/strict";
import { pixCopiaECola, crc16 } from "../src/pix.js";

test("exemplo oficial do manual do BR Code (sem valor)", () => {
  const p = pixCopiaECola({ chave: "123e4567-e12b-12d1-a456-426655440000", nome: "Fulano de Tal", cidade: "BRASILIA", valor: 0 });
  assert.equal(p, "00020126580014br.gov.bcb.pix0136123e4567-e12b-12d1-a456-4266554400005204000053039865802BR5913Fulano de Tal6008BRASILIA62070503***63041D3D");
});

test("inclui valor, tira acentos e usa o código como txid", () => {
  const p = pixCopiaECola({ chave: "juliatto@exemplo.com", nome: "Juliatto Café Colonial", cidade: "Caxias do Sul", valor: 37.5, txid: "JU5F3VJ" });
  assert.match(p, /540537\.50/);
  assert.match(p, /5922Juliatto Cafe Colonial/);
  assert.match(p, /6013Caxias do Sul/);
  assert.match(p, /62110507JU5F3VJ/);
  assert.equal(p.slice(-4), crc16(p.slice(0, -4)));
});
