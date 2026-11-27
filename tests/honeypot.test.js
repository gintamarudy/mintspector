/**
 * Tests for js/checks/honeypot.js
 * Run with: node tests/honeypot.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getPair, simulateBuy, simulateSell, checkHoneypot } from '../js/checks/honeypot.js';

test('getPair - returns pair address when pair exists', async () => {
    const rpc = {
        call: async () => '0x00000000000000000000000058f876857a02d6762e0101bb5c46a8c1ed44dc16'
    };

    const pair = await getPair(rpc, '0x0000000000000000000000000000000000000001');
    assert.equal(pair, '0x58f876857a02d6762e0101bb5c46a8c1ed44dc16');
});

test('getPair - returns null when no pair exists (zero address)', async () => {
    const rpc = {
        call: async () => '0x0000000000000000000000000000000000000000000000000000000000000000'
    };

    const pair = await getPair(rpc, '0x0000000000000000000000000000000000000001');
    assert.equal(pair, null);
});

test('simulateBuy - returns amountOut on success', async () => {
    const rpc = {
        call: async () => {
            // Mock getAmountsOut result: [amountIn, amountOut]
            // offset (32) + length (32) + amounts[0] (32) + amounts[1] (32)
            return '0x' +
                '0000000000000000000000000000000000000000000000000000000000000020' + // offset
                '0000000000000000000000000000000000000000000000000000000000000002' + // length
                '00000000000000000000000000000000000000000000000016345785d8a0000' + // 100000000000000000
                '0000000000000000000000000000000000000000000000056bc75e2d63100000'; // 100000000000000000000
        }
    };

    const result = await simulateBuy(rpc, '0x0000000000000000000000000000000000000001');
    assert.equal(result.success, true);
    assert.equal(result.amountOut, '100000000000000000000');
});

test('simulateBuy - returns error when call reverts', async () => {
    const rpc = {
        call: async () => {
            throw new Error('execution reverted');
        }
    };

    const result = await simulateBuy(rpc, '0x0000000000000000000000000000000000000001');
    assert.equal(result.success, false);
    assert.match(result.error, /execution reverted/);
});

test('simulateSell - returns success when transfer succeeds', async () => {
    const rpc = {
        call: async () => '0x0000000000000000000000000000000000000000000000000000000000000001'
    };

    const result = await simulateSell(
        rpc,
        '0x0000000000000000000000000000000000000001',
        '0x0000000000000000000000000000000000000002',
        '100000000000000000000'
    );
    assert.equal(result.success, true);
});

test('simulateSell - returns error when transfer reverts', async () => {
    const rpc = {
        call: async () => {
            throw new Error('execution reverted: transfer failed');
        }
    };

    const result = await simulateSell(
        rpc,
        '0x0000000000000000000000000000000000000001',
        '0x0000000000000000000000000000000000000002',
        '100000000000000000000'
    );
    assert.equal(result.success, false);
    assert.match(result.error, /transfer failed/);
});

test('checkHoneypot - full flow with no pair', async () => {
    const rpc = {
        call: async () => '0x0000000000000000000000000000000000000000000000000000000000000000'
    };

    const result = await checkHoneypot(rpc, '0x0000000000000000000000000000000000000001');
    assert.equal(result.hasPair, false);
    assert.equal(result.pairAddress, null);
    assert.equal(result.buySuccess, false);
    assert.equal(result.sellSuccess, false);
});

test('checkHoneypot - full flow with honeypot (sell fails)', async () => {
    let callCount = 0;
    const rpc = {
        call: async (method, params) => {
            callCount++;
            if (callCount === 1) {
                // getPair
                return '0x00000000000000000000000058f876857a02d6762e0101bb5c46a8c1ed44dc16';
            } else if (callCount === 2) {
                // getAmountsOut
                return '0x' +
                    '0000000000000000000000000000000000000000000000000000000000000020' +
                    '0000000000000000000000000000000000000000000000000000000000000002' +
                    '00000000000000000000000000000000000000000000000016345785d8a0000' +
                    '0000000000000000000000000000000000000000000000056bc75e2d63100000';
            } else {
                // transfer (sell) - revert
                throw new Error('execution reverted: honeypot');
            }
        }
    };

    const result = await checkHoneypot(rpc, '0x0000000000000000000000000000000000000001');
    assert.equal(result.hasPair, true);
    assert.equal(result.pairAddress, '0x58f876857a02d6762e0101bb5c46a8c1ed44dc16');
    assert.equal(result.buySuccess, true);
    assert.equal(result.sellSuccess, false);
    assert.match(result.sellError, /honeypot/);
});

test('checkHoneypot - WBNB special case (not applicable)', async () => {
    const rpc = {
        call: async () => {
            throw new Error('Should not make any RPC calls for WBNB');
        }
    };

    const result = await checkHoneypot(rpc, '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c');
    assert.equal(result.hasPair, false);
    assert.equal(result.pairAddress, null);
    assert.equal(result.buySuccess, false);
    assert.equal(result.sellSuccess, false);
    assert.equal(result.isWbnb, true);
    assert.match(result.error, /Not applicable — token is WBNB itself/);
});

test('getPair - WBNB uses BUSD pair', async () => {
    const rpc = {
        call: async (method, params) => {
            // Check that the call includes BUSD address (0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56)
            const data = params[0].data;
            assert.match(data, /e9e7cea3dedca5984780bafc599bd69add087d56/i, 'Should query WBNB/BUSD pair');
            return '0x00000000000000000000000058f876857a02d6762e0101bb5c46a8c1ed44dc16';
        }
    };

    const pair = await getPair(rpc, '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c');
    assert.equal(pair, '0x58f876857a02d6762e0101bb5c46a8c1ed44dc16');
});

console.log('All honeypot.js tests passed ✓');
