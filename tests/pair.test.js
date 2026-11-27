/**
 * Tests for js/checks/pair.js (Task 16: multi-quote pair lookup)
 * Run with: node tests/pair.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { findPair, getPair, QUOTE_TOKENS, WBNB_ADDRESS, USDT_ADDRESS, BUSD_ADDRESS } from '../js/checks/pair.js';

const WBNB_PAIR = '0x58f876857a02d6762e0101bb5c46a8c1ed44dc16';
const USDT_PAIR = '0xE6efCdEf2b720d1eca2b69eDB7ef357725680BEa';
const BUSD_PAIR = '0x1111111111111111111111111111111111111111';
const ZERO = '0x' + '0'.repeat(64);
const TOKEN = '0x0000000000000000000000000000000000000001';
const WBNB_TOKEN = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';

/**
 * Build an rpc mock that answers factory.getPair per quote token.
 * @param {Object} byQuote - { wbnb: returnValue, usdt: returnValue, busd: returnValue }
 * @param {Array} [seen] - optional array collecting the quote addresses queried, in order
 */
function pairMock(byQuote, seen) {
    return {
        call: async (method, params) => {
            const data = params[0].data;
            const quote = '0x' + data.slice(-40);
            if (seen) seen.push(quote.toLowerCase());
            const q = quote.toLowerCase();
            if (q === WBNB_ADDRESS.toLowerCase()) return byQuote.wbnb !== undefined ? byQuote.wbnb : ZERO;
            if (q === USDT_ADDRESS.toLowerCase()) return byQuote.usdt !== undefined ? byQuote.usdt : ZERO;
            if (q === BUSD_ADDRESS.toLowerCase()) return byQuote.busd !== undefined ? byQuote.busd : ZERO;
            throw new Error('Unexpected quote token in getPair call: ' + quote);
        }
    };
}

const pairReturn = (pair) => '0x000000000000000000000000' + pair.slice(2);

test('QUOTE_TOKENS - priority order WBNB, USDT, BUSD with sane sim amounts', () => {
    assert.deepEqual(QUOTE_TOKENS.map(q => q.symbol), ['WBNB', 'USDT', 'BUSD']);
    assert.equal(QUOTE_TOKENS[0].simAmount, '100000000000000000'); // 0.1 BNB
    assert.equal(QUOTE_TOKENS[1].simAmount, '100000000000000000000'); // 100 USDT
    assert.equal(QUOTE_TOKENS[2].simAmount, '100000000000000000000'); // 100 BUSD
    // All three quotes use 18 decimals on BSC (Binance-peg USDT is 18, not 6)
    assert.ok(QUOTE_TOKENS.every(q => q.decimals === 18));
});

test('findPair - returns WBNB pair first when it exists', async () => {
    const seen = [];
    const rpc = pairMock({ wbnb: pairReturn(WBNB_PAIR), usdt: pairReturn(USDT_PAIR), busd: pairReturn(BUSD_PAIR) }, seen);
    const found = await findPair(rpc, TOKEN);
    assert.equal(found.pairAddress, WBNB_PAIR);
    assert.equal(found.quote.symbol, 'WBNB');
    assert.equal(found.quote.address, WBNB_ADDRESS);
    assert.deepEqual(seen, [WBNB_ADDRESS.toLowerCase()], 'Should stop after the first hit');
});

test('findPair - falls back to USDT when no WBNB pair', async () => {
    const seen = [];
    const rpc = pairMock({ wbnb: ZERO, usdt: pairReturn(USDT_PAIR), busd: pairReturn(BUSD_PAIR) }, seen);
    const found = await findPair(rpc, TOKEN);
    assert.equal(found.pairAddress, USDT_PAIR);
    assert.equal(found.quote.symbol, 'USDT');
    assert.equal(found.quote.address, USDT_ADDRESS);
    assert.deepEqual(seen, [WBNB_ADDRESS.toLowerCase(), USDT_ADDRESS.toLowerCase()]);
});

test('findPair - falls back to BUSD when no WBNB or USDT pair', async () => {
    const rpc = pairMock({ wbnb: ZERO, usdt: ZERO, busd: pairReturn(BUSD_PAIR) });
    const found = await findPair(rpc, TOKEN);
    assert.equal(found.pairAddress, BUSD_PAIR);
    assert.equal(found.quote.symbol, 'BUSD');
});

test('findPair - returns null when no pair exists against any quote', async () => {
    const seen = [];
    const rpc = pairMock({ wbnb: ZERO, usdt: ZERO, busd: ZERO }, seen);
    const found = await findPair(rpc, TOKEN);
    assert.equal(found, null);
    assert.equal(seen.length, 3, 'Should try all three quotes before giving up');
});

test('findPair - WBNB token only queries BUSD (never WBNB as quote)', async () => {
    const seen = [];
    const rpc = pairMock({ busd: pairReturn(BUSD_PAIR) }, seen);
    const found = await findPair(rpc, WBNB_TOKEN);
    assert.equal(found.pairAddress, BUSD_PAIR);
    assert.equal(found.quote.symbol, 'BUSD');
    assert.deepEqual(seen, [BUSD_ADDRESS.toLowerCase()]);
});

test('getPair - wrapper returns address of first pair found', async () => {
    const rpc = pairMock({ wbnb: ZERO, usdt: pairReturn(USDT_PAIR) });
    const pair = await getPair(rpc, TOKEN);
    assert.equal(pair, USDT_PAIR);
});

test('getPair - wrapper returns null when no pair exists', async () => {
    const rpc = pairMock({ wbnb: ZERO, usdt: ZERO, busd: ZERO });
    const pair = await getPair(rpc, TOKEN);
    assert.equal(pair, null);
});

console.log('All pair.js tests passed ✓');
