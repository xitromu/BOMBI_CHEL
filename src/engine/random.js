export class Random {
  constructor(seed = null) {
    this.mt = new Uint32Array(624);
    this.index = 624;
    if (seed === null) {
      const data = new Uint32Array(4);
      if (globalThis.crypto?.getRandomValues) globalThis.crypto.getRandomValues(data);
      else for (let i = 0; i < data.length; i++) data[i] = Math.floor(Math.random() * 0x100000000);
      this.initByArray(data);
    } else if (typeof seed === 'number' && Number.isInteger(seed)) {
      let n = BigInt(Math.abs(seed));
      const words = [];
      do {
        words.push(Number(n & 0xffffffffn));
        n >>= 32n;
      } while (n > 0n);
      this.initByArray(words);
    } else {
      const text = String(seed);
      const bytes = new TextEncoder().encode(text);
      const words = [];
      for (let i = 0; i < bytes.length; i += 4) {
        let word = 0;
        for (let j = 0; j < 4 && i + j < bytes.length; j++) word |= bytes[i + j] << (8 * j);
        words.push(word >>> 0);
      }
      this.initByArray(words.length ? words : [0]);
    }
  }

  initGenrand(seed) {
    this.mt[0] = seed >>> 0;
    for (let i = 1; i < 624; i++) {
      const previous = this.mt[i - 1] ^ (this.mt[i - 1] >>> 30);
      this.mt[i] = (Math.imul(1812433253, previous) + i) >>> 0;
    }
  }

  initByArray(key) {
    this.initGenrand(19650218);
    let i = 1, j = 0;
    for (let k = Math.max(624, key.length); k > 0; k--) {
      const previous = this.mt[i - 1] ^ (this.mt[i - 1] >>> 30);
      this.mt[i] = ((this.mt[i] ^ Math.imul(previous, 1664525)) + key[j] + j) >>> 0;
      i++; j++;
      if (i >= 624) { this.mt[0] = this.mt[623]; i = 1; }
      if (j >= key.length) j = 0;
    }
    for (let k = 623; k > 0; k--) {
      const previous = this.mt[i - 1] ^ (this.mt[i - 1] >>> 30);
      this.mt[i] = ((this.mt[i] ^ Math.imul(previous, 1566083941)) - i) >>> 0;
      i++;
      if (i >= 624) { this.mt[0] = this.mt[623]; i = 1; }
    }
    this.mt[0] = 0x80000000;
    this.index = 624;
  }

  uint32() {
    if (this.index >= 624) {
      for (let i = 0; i < 624; i++) {
        const y = (this.mt[i] & 0x80000000) | (this.mt[(i + 1) % 624] & 0x7fffffff);
        this.mt[i] = this.mt[(i + 397) % 624] ^ (y >>> 1) ^ ((y & 1) ? 0x9908b0df : 0);
      }
      this.index = 0;
    }
    let y = this.mt[this.index++];
    y ^= y >>> 11;
    y ^= (y << 7) & 0x9d2c5680;
    y ^= (y << 15) & 0xefc60000;
    y ^= y >>> 18;
    return y >>> 0;
  }

  getrandbits(bits) {
    if (bits <= 0) return 0;
    if (bits <= 32) return this.uint32() >>> (32 - bits);
    let value = 0n;
    for (let left = bits; left > 0; left -= 32) value = (value << 32n) | BigInt(this.uint32());
    return value;
  }

  random() {
    const a = this.uint32() >>> 5;
    const b = this.uint32() >>> 6;
    return (a * 67108864 + b) / 9007199254740992;
  }

  randbelow(n) {
    const bits = Math.floor(Math.log2(n)) + 1;
    let value;
    do value = this.getrandbits(bits); while (value >= n);
    return value;
  }

  choice(list) {
    return list[this.randbelow(list.length)];
  }

  shuffle(list) {
    for (let i = list.length - 1; i > 0; i--) {
      const j = this.randbelow(i + 1);
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  }

  sample(list, count) {
    const n = list.length;
    if (count < 0 || count > n) throw new Error('Sample larger than population');
    let setsize = 21;
    if (count > 5) setsize += 4 ** Math.ceil(Math.log(count * 3) / Math.log(4));
    if (n <= setsize) {
      const pool = [...list];
      const result = [];
      for (let i = 0; i < count; i++) {
        const j = this.randbelow(n - i);
        result.push(pool[j]);
        pool[j] = pool[n - i - 1];
      }
      return result;
    }
    const selected = new Set();
    const out = [];
    for (let i = 0; i < count; i++) {
      let j = this.randbelow(n);
      while (selected.has(j)) j = this.randbelow(n);
      selected.add(j);
      out.push(list[j]);
    }
    return out;
  }
}
