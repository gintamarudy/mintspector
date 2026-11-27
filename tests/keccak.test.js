/**
 * Tests for js/checks/keccak.js
 * Run with: node tests/keccak.test.js
 *
 * Vectors:
 * - empty + "abc": standard Keccak-256 test vectors.
 * - SQUID storage keys: computed independently with Python
 *   (pycryptodome) from live BSC data, 28 Nov 2026 — the balance slot
 *   (pair, slot 101) key was confirmed on-chain via eth_getStorageAt
 *   (value == pair reserve exactly).
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { keccak256, keccak256Hex } from '../js/checks/keccak.js';

test('keccak256 - empty input', () => {
    assert.equal(
        keccak256(new Uint8Array(0)),
        '0xc5d2460186f7233c927e7db2dcc703c0e500b653ca82273b7bfad8045d85a470'
    );
});

test('keccak256 - "abc"', () => {
    assert.equal(
        keccak256(new TextEncoder().encode('abc')),
        '0x4e03657aea45a94fc7d47ba826c8d667c0d1e6e33a64a036ec44f58fa12d6c45'
    );
});

test('keccak256Hex - SQUID balance slot key (pair, slot 101)', () => {
    const pair = '0x683c425d917e8fef34c8bbbeab57246dd2a8b718';
    const key = pair.slice(2).padStart(64, '0') + (101).toString(16).padStart(64, '0');
    assert.equal(
        keccak256Hex(key),
        '0x24bef72f1e367828b2f071be583e372261266106168535fd4cfef12bad7d90f0'
    );
});

test('keccak256Hex - SQUID allowance slot key (dead -> router, slot 102)', () => {
    const dead = '0x000000000000000000000000000000000000dEaD';
    const router = '0x10ED43C718714eb63d5aA57B78B54704E256024E';
    const inner = keccak256Hex(dead.slice(2).padStart(64, '0') + (102).toString(16).padStart(64, '0'));
    const key = keccak256Hex(router.slice(2).padStart(64, '0') + inner.slice(2));
    assert.equal(key, '0xe05c805bec9b159d544aba83f4add61b226b89c0bff991b15776495640289fcd');
});

console.log('All keccak.js tests passed ✓');
