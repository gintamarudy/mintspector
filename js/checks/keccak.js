/**
 * MintSpector — Keccak-256 (original Keccak, NOT SHA3-256)
 *
 * Pure-JS implementation, no dependencies. Needed for ERC-20 storage
 * slot discovery (Task 15): mapping keys are keccak256(abi.encode(key,
 * slot)). The padding is the original Keccak 0x01...0x80, which differs
 * from FIPS-202 SHA3 (0x06...0x80) — do NOT substitute a SHA3 library.
 *
 * Verified against live SQUID storage keys (see tests/keccak.test.js).
 */

const MASK64 = (1n << 64n) - 1n;

// Round constants (Keccak-f1600)
const RC = [
    0x0000000000000001n, 0x0000000000008082n, 0x800000000000808an,
    0x8000000080008000n, 0x000000000000808bn, 0x0000000080000001n,
    0x8000000080008081n, 0x8000000000008009n, 0x000000000000008an,
    0x0000000000000088n, 0x0000000080008009n, 0x000000008000000an,
    0x000000008000808bn, 0x800000000000008bn, 0x8000000000008089n,
    0x8000000000008003n, 0x8000000000008002n, 0x8000000000000080n,
    0x000000000000800an, 0x800000008000000an, 0x8000000080008081n,
    0x8000000000008080n, 0x0000000080000001n, 0x8000000080008008n,
];

// Rotation offsets r[x][y]
const R = [
    [0, 36, 3, 41, 18],
    [1, 44, 10, 45, 2],
    [62, 6, 43, 15, 61],
    [28, 55, 25, 21, 56],
    [27, 20, 39, 8, 14],
];

function rotl(x, n) {
    if (n === 0) return x;
    const bn = BigInt(n);
    return ((x << bn) | (x >> (64n - bn))) & MASK64;
}

function keccakF1600(state) {
    // state: 25 BigInts, lane index = x + 5*y
    for (let round = 0; round < 24; round++) {
        // Theta
        const C = new Array(5);
        for (let x = 0; x < 5; x++) {
            C[x] = state[x] ^ state[x + 5] ^ state[x + 10] ^ state[x + 15] ^ state[x + 20];
        }
        const D = new Array(5);
        for (let x = 0; x < 5; x++) {
            D[x] = C[(x + 4) % 5] ^ rotl(C[(x + 1) % 5], 1);
        }
        for (let x = 0; x < 5; x++) {
            for (let y = 0; y < 5; y++) {
                state[x + 5 * y] ^= D[x];
            }
        }
        // Rho + Pi
        const B = new Array(25);
        for (let x = 0; x < 5; x++) {
            for (let y = 0; y < 5; y++) {
                B[y + 5 * ((2 * x + 3 * y) % 5)] = rotl(state[x + 5 * y], R[x][y]);
            }
        }
        // Chi
        for (let x = 0; x < 5; x++) {
            for (let y = 0; y < 5; y++) {
                state[x + 5 * y] = B[x + 5 * y] ^ ((~B[((x + 1) % 5) + 5 * y]) & B[((x + 2) % 5) + 5 * y]);
            }
        }
        // Iota
        state[0] ^= RC[round];
    }
}

/**
 * Keccak-256 of a byte array.
 * @param {Uint8Array} bytes - Input bytes
 * @returns {string} 0x-prefixed 64-char hex digest
 */
export function keccak256(bytes) {
    const RATE = 136; // bytes (1088 bits) for Keccak-256
    const state = new Array(25).fill(0n);

    // Absorb full blocks
    let offset = 0;
    while (offset + RATE <= bytes.length) {
        for (let i = 0; i < RATE / 8; i++) {
            let lane = 0n;
            for (let b = 0; b < 8; b++) {
                lane |= BigInt(bytes[offset + i * 8 + b]) << BigInt(8 * b);
            }
            state[i] ^= lane;
        }
        keccakF1600(state);
        offset += RATE;
    }

    // Final block with Keccak padding: 0x01 ... 0x80
    const block = new Uint8Array(RATE);
    const remaining = bytes.length - offset;
    block.set(bytes.subarray(offset));
    block[remaining] = 0x01;
    block[RATE - 1] |= 0x80;
    for (let i = 0; i < RATE / 8; i++) {
        let lane = 0n;
        for (let b = 0; b < 8; b++) {
            lane |= BigInt(block[i * 8 + b]) << BigInt(8 * b);
        }
        state[i] ^= lane;
    }
    keccakF1600(state);

    // Squeeze 32 bytes (first 4 lanes, little-endian)
    let out = '';
    for (let i = 0; i < 4; i++) {
        const lane = state[i];
        for (let b = 0; b < 8; b++) {
            out += Number((lane >> BigInt(8 * b)) & 0xffn).toString(16).padStart(2, '0');
        }
    }
    return '0x' + out;
}

/**
 * Keccak-256 of a hex string (with or without 0x prefix).
 * @param {string} hex - Hex-encoded bytes
 * @returns {string} 0x-prefixed 64-char hex digest
 */
export function keccak256Hex(hex) {
    const clean = hex.startsWith('0x') ? hex.slice(2) : hex;
    const bytes = new Uint8Array(clean.length / 2);
    for (let i = 0; i < bytes.length; i++) {
        bytes[i] = parseInt(clean.slice(i * 2, i * 2 + 2), 16);
    }
    return keccak256(bytes);
}
