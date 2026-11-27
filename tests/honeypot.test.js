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

test('checkHoneypot - RPC failure mid-simulation is INCONCLUSIVE, not a honeypot (Task 15)', async () => {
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
                // Every later call (holder search, override path) fails
                throw new Error('execution reverted: honeypot');
            }
        }
    };

    const result = await checkHoneypot(rpc, '0x0000000000000000000000000000000000000001');
    assert.equal(result.hasPair, true);
    assert.equal(result.buySuccess, true);
    assert.equal(result.sellSuccess, false);
    // Task 15: a simulation that could not run is inconclusive (+0),
    // never a honeypot flag — even though the error text says "honeypot"
    assert.equal(result.conclusive, false);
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

// --- Task 16: multi-quote pair lookup ---

test('simulateBuy - uses USDT path when USDT quote is passed', async () => {
    const { QUOTE_TOKENS } = await import('../js/checks/pair.js');
    let seenData;
    const rpc = {
        call: async (method, params) => {
            seenData = params[0].data;
            return '0x' +
                '0000000000000000000000000000000000000000000000000000000000000020' +
                '0000000000000000000000000000000000000000000000000000000000000002' +
                '0000000000000000000000000000000000000000000000056bc75e2d63100000' +
                '000000000000000000000000000000000000000000000001c6bf526340000000';
        }
    };

    const result = await simulateBuy(rpc, '0x0000000000000000000000000000000000000001', QUOTE_TOKENS[1]);
    assert.equal(result.success, true);
    // Path must be [USDT, token]: first path address is USDT
    assert.match(seenData, /55d398326f99059ff775485246999027b3197955/i, 'Buy path should start with USDT');
    // Default amountIn for USDT quote is 100 USDT (100e18, 18 decimals on BSC)
    assert.match(seenData, /^0xd06ca61f0000000000000000000000000000000000000000000000056bc75e2d63100000/i,
        'Buy amountIn should be 100 USDT in 18-decimal units');
});

test('checkHoneypot - reports quoteSymbol WBNB for a WBNB pair', async () => {
    let callCount = 0;
    const rpc = {
        call: async (method, params) => {
            callCount++;
            if (callCount === 1) {
                return '0x00000000000000000000000058f876857a02d6762e0101bb5c46a8c1ed44dc16'; // pair
            } else if (callCount === 2) {
                return '0x' +
                    '0000000000000000000000000000000000000000000000000000000000000020' +
                    '0000000000000000000000000000000000000000000000000000000000000002' +
                    '00000000000000000000000000000000000000000000000016345785d8a0000' +
                    '0000000000000000000000000000000000000000000000056bc75e2d63100000';
            }
            return '0x0000000000000000000000000000000000000000000000000000000000000001'; // sell OK
        }
    };

    const result = await checkHoneypot(rpc, '0x0000000000000000000000000000000000000001');
    assert.equal(result.hasPair, true);
    assert.equal(result.buySuccess, true);
    assert.equal(result.sellSuccess, true);
    assert.equal(result.quoteSymbol, 'WBNB');
    assert.equal(result.quoteAddress, '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c');
});

test('checkHoneypot - falls back to USDT pair and reports it (JAGENT-like)', async () => {
    let callCount = 0;
    const rpc = {
        call: async (method, params) => {
            callCount++;
            if (callCount === 1) {
                // getPair(token, WBNB) -> no pair
                assert.match(params[0].data, /bb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c/i, 'First lookup should try WBNB');
                return '0x0000000000000000000000000000000000000000000000000000000000000000';
            } else if (callCount === 2) {
                // getPair(token, USDT) -> JAGENT/USDT pair
                assert.match(params[0].data, /55d398326f99059ff775485246999027b3197955/i, 'Second lookup should try USDT');
                return '0x000000000000000000000000e6efcdef2b720d1eca2b69edb7ef357725680bea';
            } else if (callCount === 3) {
                // getAmountsOut via USDT path
                assert.match(params[0].data, /55d398326f99059ff775485246999027b3197955/i, 'Buy path should use USDT');
                return '0x' +
                    '0000000000000000000000000000000000000000000000000000000000000020' +
                    '0000000000000000000000000000000000000000000000000000000000000002' +
                    '0000000000000000000000000000000000000000000000056bc75e2d63100000' +
                    '000000000000000000000000000000000000000000000001c6bf526340000000';
            }
            return '0x0000000000000000000000000000000000000000000000000000000000000001'; // sell OK
        }
    };

    const result = await checkHoneypot(rpc, '0x8e6442663A4F8C50b6132c68d42A30E7DFE4Ae15');
    assert.equal(result.hasPair, true);
    assert.equal(result.pairAddress, '0xe6efcdef2b720d1eca2b69edb7ef357725680bea');
    assert.equal(result.quoteSymbol, 'USDT');
    assert.equal(result.buySuccess, true);
    assert.equal(result.sellSuccess, true);
});

console.log('All honeypot.js tests passed ✓');

// --- Task 15: holder-based real sell-path simulation ---
// Mock RPC factory: simulates a token + pair + router with configurable
// holder balances, allowances, storage layout, and revert behaviour.

import { keccak256Hex } from '../js/checks/keccak.js';
import { TRANSFER_TOPIC, APPROVAL_TOPIC } from '../js/checks/honeypot.js';

const M_TOKEN = '0x0000000000000000000000000000000000000001';
const M_PAIR = '0x0000000000000000000000000000000000000002';
const M_ROUTER = '0x10ED43C718714eb63d5aA57B78B54704E256024E';
const M_DEAD = '0x000000000000000000000000000000000000dEaD';
const M_MAX = '115792089237316195423570985008687907853269984665640564039457584007913129639935';

function mEncAddr(a) { return a.slice(2).toLowerCase().padStart(64, '0'); }
function mEncUint(n) { return BigInt(n).toString(16).padStart(64, '0'); }
function mMappingKey(key, slot) { return keccak256Hex(mEncAddr(key) + mEncUint(slot)); }
function mU256(n) { return '0x' + BigInt(n).toString(16).padStart(64, '0'); }

function mockRpc(cfg = {}) {
    const {
        pair = M_PAIR,
        buyOut = '100000000000000000000',
        buyReverts = false,
        holderBalances = { [M_TOKEN.toLowerCase()]: '1000000000000000000000' },
        holderAllowances = { [M_TOKEN.toLowerCase()]: M_MAX },
        deadBalance = '0',
        pairBalance = '500000000000000000000',
        balanceSlot = null,
        reflectionSlot = null,
        transferFrom = 'ok',
        transferFromAllowanceRetry = false,
        swap = 'ok',
        transferLogs = [],
        approvalLogs = [],
    } = cfg;
    let tfCalls = 0;
    return {
        call: async (method, params) => {
            if (method === 'eth_blockNumber') return '0x1000000';
            if (method === 'eth_getLogs') {
                const topics = params[0]?.topics || [];
                if (topics[0] === TRANSFER_TOPIC) return transferLogs;
                if (topics[0] === APPROVAL_TOPIC) return approvalLogs;
                return [];
            }
            if (method === 'eth_getStorageAt') {
                const key = params[1];
                if (balanceSlot !== null && key.toLowerCase() === mMappingKey(M_PAIR, balanceSlot).toLowerCase()) {
                    return mU256(pairBalance);
                }
                return mU256(0);
            }
            if (method === 'eth_call') {
                const tx = params[0];
                const data = (tx.data || '').toLowerCase();
                if (data.startsWith('0xe6a43905')) { // getPair
                    return pair ? '0x' + pair.slice(2).padStart(64, '0') : mU256(0);
                }
                if (data.startsWith('0xd06ca61f')) { // getAmountsOut
                    if (buyReverts) throw new Error('execution reverted: buy failed');
                    return '0x' +
                        '0000000000000000000000000000000000000000000000000000000000000020' +
                        '0000000000000000000000000000000000000000000000000000000000000002' +
                        mEncUint('100000000000000000') + mEncUint(buyOut);
                }
                if (data.startsWith('0x0902f1ac')) { // getReserves
                    return '0x' + mEncUint(pairBalance) + mEncUint('1000000000000000000000') + mEncUint(1700000000);
                }
                if (data.startsWith('0x0dfe1681')) { // token0
                    return '0x' + M_TOKEN.slice(2).padStart(64, '0');
                }
                if (data.startsWith('0x70a08231')) { // balanceOf
                    const holder = '0x' + data.slice(10, 74).slice(-40);
                    if (reflectionSlot !== null && params[2] && holder.toLowerCase() === M_PAIR.toLowerCase()) {
                        const diff = params[2][M_TOKEN]?.stateDiff || params[2][M_TOKEN.toLowerCase()]?.stateDiff || {};
                        for (const [k, v] of Object.entries(diff)) {
                            if (k.toLowerCase() === mMappingKey(M_PAIR, reflectionSlot).toLowerCase() && BigInt(v) === 0n) {
                                return mU256(0);
                            }
                        }
                    }
                    const bal = holder.toLowerCase() === M_PAIR.toLowerCase() ? pairBalance
                        : holderBalances[holder.toLowerCase()]
                        ?? (holder.toLowerCase() === M_DEAD.toLowerCase() ? deadBalance : '0');
                    return mU256(bal);
                }
                if (data.startsWith('0xdd62ed3e')) { // allowance
                    const owner = '0x' + data.slice(10, 74).slice(-40);
                    return mU256(holderAllowances[owner.toLowerCase()] ?? '0');
                }
                if (data.startsWith('0x23b872dd')) { // transferFrom
                    tfCalls++;
                    if (transferFromAllowanceRetry && params[2] && tfCalls === 1) {
                        throw new Error('execution reverted: ERC20: transfer amount exceeds allowance');
                    }
                    if (transferFrom !== 'ok') throw new Error(transferFrom);
                    return mU256(1);
                }
                if (data.startsWith('0x791ac947') || data.startsWith('0x5c11d795')) { // router swap
                    if (swap !== 'ok') throw new Error(swap);
                    return '0x';
                }
                throw new Error('unexpected eth_call: ' + data.slice(0, 10));
            }
            throw new Error('unexpected method: ' + method);
        }
    };
}

test('Task 15 - taxed token (AGC-like): holder sell succeeds, conclusive, method holder', async () => {
    const rpc = mockRpc(); // token contract holds 1000, max allowance, swap OK
    const result = await checkHoneypot(rpc, M_TOKEN);
    assert.equal(result.hasPair, true);
    assert.equal(result.buySuccess, true);
    assert.equal(result.sellSuccess, true);
    assert.equal(result.conclusive, true);
    assert.equal(result.method, 'holder');
});

test('Task 15 - inconclusive: no holder, no storage slot', async () => {
    const rpc = mockRpc({
        holderBalances: {}, holderAllowances: {}, deadBalance: '0',
        balanceSlot: null, reflectionSlot: null
    });
    const result = await checkHoneypot(rpc, M_TOKEN);
    assert.equal(result.buySuccess, true);
    assert.equal(result.sellSuccess, false);
    assert.equal(result.conclusive, false);
    assert.equal(result.method, 'none');
    assert.match(result.sellError, /inconclusive/);
});

test('Task 15 - buy failure is inconclusive, not a honeypot', async () => {
    const rpc = mockRpc({ buyReverts: true });
    const result = await checkHoneypot(rpc, M_TOKEN);
    assert.equal(result.buySuccess, false);
    assert.equal(result.sellSuccess, false);
    assert.equal(result.conclusive, false);
    assert.match(result.error, /Buy simulation failed/);
});

test('Task 15 - real honeypot (SQUID-like): transferFrom blocked from a valid holder', async () => {
    const rpc = mockRpc({ transferFrom: 'execution reverted: transfers disabled by owner' });
    const result = await checkHoneypot(rpc, M_TOKEN);
    assert.equal(result.buySuccess, true);
    assert.equal(result.sellSuccess, false);
    assert.equal(result.conclusive, true);
    assert.equal(result.method, 'holder');
    assert.match(result.sellError, /transfers disabled/);
});

test('Task 15 - real honeypot at swap stage: transferFrom OK, router swap reverts', async () => {
    const rpc = mockRpc({ swap: 'execution reverted: Pancake: K' });
    const result = await checkHoneypot(rpc, M_TOKEN);
    assert.equal(result.sellSuccess, false);
    assert.equal(result.conclusive, true);
    assert.equal(result.method, 'holder');
    assert.match(result.sellError, /Pancake: K/);
});

test('Task 15 - override path (SQUID-live-like): no holder, slot 101 discovered, swap OK', async () => {
    const rpc = mockRpc({
        holderBalances: {}, holderAllowances: {},
        deadBalance: '40000000000000000000000000', // dead holds plenty
        balanceSlot: 101
    });
    const result = await checkHoneypot(rpc, M_TOKEN);
    assert.equal(result.buySuccess, true);
    assert.equal(result.sellSuccess, true);
    assert.equal(result.conclusive, true);
    assert.equal(result.method, 'override');
});

test('Task 15 - override path retries allowance slot (+1 fails, +2 works)', async () => {
    const rpc = mockRpc({
        holderBalances: {}, holderAllowances: {},
        deadBalance: '40000000000000000000000000',
        balanceSlot: 101,
        transferFromAllowanceRetry: true
    });
    const result = await checkHoneypot(rpc, M_TOKEN);
    assert.equal(result.sellSuccess, true);
    assert.equal(result.conclusive, true);
    assert.equal(result.method, 'override');
});

test('Task 15 - allowance/balance revert from holder is inconclusive, falls to override', async () => {
    // Holder's allowance is stale (0) despite being found — the holder
    // path must not call this a honeypot; the override path then decides.
    const rpc = mockRpc({
        holderBalances: { [M_TOKEN.toLowerCase()]: '1000000000000000000000' },
        holderAllowances: { [M_TOKEN.toLowerCase()]: '0' },
        deadBalance: '40000000000000000000000000',
        balanceSlot: 0
    });
    const result = await checkHoneypot(rpc, M_TOKEN);
    assert.equal(result.sellSuccess, true);
    assert.equal(result.conclusive, true);
    assert.equal(result.method, 'override');
});

test('Task 15 - reflection token (JAGENT-like): probe finds slot 0, override swap OK', async () => {
    const rpc = mockRpc({
        holderBalances: {}, holderAllowances: {},
        deadBalance: '40000000000000000000000000',
        balanceSlot: null, reflectionSlot: 0
    });
    const result = await checkHoneypot(rpc, M_TOKEN);
    assert.equal(result.sellSuccess, true);
    assert.equal(result.conclusive, true);
    assert.equal(result.method, 'override');
});

console.log('All Task 15 honeypot tests passed ✓');
