// Código QR Modelo 2, versão 4-L, modo byte, máscara 0.
// A URL pública de uma vitrine (domínio fixo + UUID) usa 65 bytes,
// abaixo da capacidade de 78 bytes desta versão. Não depende de serviço externo.
const SIZE = 33;
const DATA_BYTES = 80;
const ECC_BYTES = 20;
const FORMAT_L_MASK_0 = 0x77c4;

export function storefrontUrl(id: string): string | null {
  return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(id)
    ? `https://tafechado.app/perfil/${id.toLowerCase()}`
    : null;
}

function multiply(a: number, b: number): number {
  let result = 0;
  for (let i = 7; i >= 0; i--) {
    result = (result << 1) ^ ((result >>> 7) * 0x11d);
    result ^= ((b >>> i) & 1) * a;
  }
  return result;
}

function correction(data: number[]): number[] {
  // Polinômio gerador Reed–Solomon de grau 20 em GF(256).
  const divisor = Array<number>(ECC_BYTES).fill(0);
  divisor[ECC_BYTES - 1] = 1;
  let root = 1;
  for (let i = 0; i < ECC_BYTES; i++) {
    for (let j = 0; j < ECC_BYTES; j++) {
      divisor[j] = multiply(divisor[j], root);
      if (j < ECC_BYTES - 1) divisor[j] ^= divisor[j + 1];
    }
    root = multiply(root, 2);
  }
  const ecc = Array<number>(ECC_BYTES).fill(0);
  for (const byte of data) {
    const factor = byte ^ ecc[0];
    ecc.shift();
    ecc.push(0);
    for (let i = 0; i < ECC_BYTES; i++) ecc[i] ^= multiply(divisor[i], factor);
  }
  return ecc;
}

export function makeStorefrontQr(id: string): boolean[][] | null {
  const url = storefrontUrl(id);
  if (!url) return null;
  const bits: number[] = [];
  function append(value: number, length: number) {
    for (let i = length - 1; i >= 0; i--) bits.push((value >>> i) & 1);
  }
  append(4, 4); // Indicador do modo byte
  append(url.length, 8);
  for (const ch of url) append(ch.charCodeAt(0), 8);
  append(0, Math.min(4, DATA_BYTES * 8 - bits.length));
  while (bits.length % 8) bits.push(0);
  const data = [];
  for (let i = 0; i < bits.length; i += 8) {
    data.push(bits.slice(i, i + 8).reduce((n, bit) => n * 2 + bit, 0));
  }
  for (let pad = 0xec; data.length < DATA_BYTES; pad ^= 0xfd) data.push(pad);

  const raw = [...data, ...correction(data)];
  const modules = Array.from({ length: SIZE }, () => Array<boolean>(SIZE).fill(false));
  const used = Array.from({ length: SIZE }, () => Array<boolean>(SIZE).fill(false));
  function set(x: number, y: number, dark: boolean) {
    if (x < 0 || y < 0 || x >= SIZE || y >= SIZE) return;
    modules[y][x] = dark;
    used[y][x] = true;
  }
  function finder(cx: number, cy: number) {
    for (let dy = -4; dy <= 4; dy++) {
      for (let dx = -4; dx <= 4; dx++) {
        const d = Math.max(Math.abs(dx), Math.abs(dy));
        set(cx + dx, cy + dy, d !== 2 && d !== 4);
      }
    }
  }
  for (let i = 0; i < SIZE; i++) {
    set(i, 6, i % 2 === 0);
    set(6, i, i % 2 === 0);
  }
  finder(3, 3);
  finder(SIZE - 4, 3);
  finder(3, SIZE - 4);
  // Único alinhador fora dos localizadores na versão 4.
  for (let dy = -2; dy <= 2; dy++) {
    for (let dx = -2; dx <= 2; dx++) {
      set(26 + dx, 26 + dy, Math.max(Math.abs(dx), Math.abs(dy)) !== 1);
    }
  }
  const formatBit = (i: number) => ((FORMAT_L_MASK_0 >>> i) & 1) !== 0;
  for (let i = 0; i <= 5; i++) set(8, i, formatBit(i));
  set(8, 7, formatBit(6));
  set(8, 8, formatBit(7));
  set(7, 8, formatBit(8));
  for (let i = 9; i < 15; i++) set(14 - i, 8, formatBit(i));
  for (let i = 0; i < 8; i++) set(SIZE - 1 - i, 8, formatBit(i));
  for (let i = 8; i < 15; i++) set(8, SIZE - 15 + i, formatBit(i));
  set(8, SIZE - 8, true);

  let index = 0;
  for (let right = SIZE - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    const upward = ((right + 1) & 2) === 0;
    for (let vertical = 0; vertical < SIZE; vertical++) {
      const y = upward ? SIZE - 1 - vertical : vertical;
      for (let offset = 0; offset < 2; offset++) {
        const x = right - offset;
        if (used[y][x]) continue;
        const bit = index < raw.length * 8 && ((raw[index >>> 3] >>> (7 - (index & 7))) & 1) !== 0;
        modules[y][x] = bit !== ((x + y) % 2 === 0);
        index++;
      }
    }
  }
  return modules;
}
