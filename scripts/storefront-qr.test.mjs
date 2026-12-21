import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { test } from 'node:test';
import { makeStorefrontQr, storefrontUrl } from '../src/lib/storefront-qr.ts';

// Fixtures calculados independentemente pelo ReportLab QRCode (v4-L, byte, mask 0).
const fixtures = [
  [
    "12345678-1234-1234-1234-123456789abc",
    "47fab90126bd49c33cb043b1136d7f922285d4b580f6953c64482c615539fd52"
  ],
  [
    "00000000-0000-0000-0000-000000000000",
    "16bed7258a29c72683c7df2825cd54485809599f4cddc379ad8e4099ba3f521b"
  ],
  [
    "aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee",
    "003d829c279e5b1dbd7286f6f66249fda2d591ec5e134ebec28d814044e4b1ab"
  ]
];

for (const [id, expected] of fixtures) {
  test(`QR íntegro: ${id}`, () => {
    const matrix = makeStorefrontQr(id);
    assert.equal(matrix.length, 33);
    assert.ok(matrix.every((row) => row.length === 33));
    const hash = createHash('sha256').update(matrix.flat().map((bit) => bit ? '1' : '0').join('')).digest('hex');
    assert.equal(hash, expected);
  });
}
test('link canônico e rejeição de IDs malformados', () => {
  const id = 'AAAAAAAA-BBBB-CCCC-DDDD-EEEEEEEEEEEE';
  assert.equal(storefrontUrl(id), 'https://tafechado.app/perfil/aaaaaaaa-bbbb-cccc-dddd-eeeeeeeeeeee');
  assert.equal(storefrontUrl('../conta'), null);
  assert.equal(makeStorefrontQr(''), null);
});
