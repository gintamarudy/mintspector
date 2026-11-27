/**
 * Tests for js/checks/taxes.js
 * Run with: node tests/taxes.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateBuyTax, calculateSellTax, getTaxLevel, simulateSellTax } from '../js/checks/taxes.js';

test('calculateBuyTax - 0% tax when amounts equal', () => {
    const tax = calculateBuyTax('1000000000000000000', '1000000000000000000');
    assert.equal(tax, 0);
});

test('calculateBuyTax - 10% tax', () => {
    const tax = calculateBuyTax('1000000000000000000', '900000000000000000');
    assert.equal(tax, 10);
});

test('calculateBuyTax - 50% tax', () => {
    const tax = calculateBuyTax('1000000000000000000', '500000000000000000');
    assert.equal(tax, 50);
});

test('calculateBuyTax - 99% tax', () => {
    const tax = calculateBuyTax('1000000000000000000', '10000000000000000');
    assert.equal(tax, 99);
});

test('calculateBuyTax - 100% tax (nothing received)', () => {
    const tax = calculateBuyTax('1000000000000000000', '0');
    assert.equal(tax, 100);
});

test('calculateBuyTax - returns 0 when actual > expected', () => {
    const tax = calculateBuyTax('1000000000000000000', '1100000000000000000');
    assert.equal(tax, 0);
});

test('calculateBuyTax - handles zero expected', () => {
    const tax = calculateBuyTax('0', '0');
    assert.equal(tax, 0);
});

test('calculateSellTax - 0% tax when amounts equal', () => {
    const tax = calculateSellTax('1000000000000000000', '100000000000000000', '100000000000000000');
    assert.equal(tax, 0);
});

test('calculateSellTax - 15% tax', () => {
    const tax = calculateSellTax('1000000000000000000', '100000000000000000', '85000000000000000');
    assert.equal(tax, 15);
});

test('calculateSellTax - 25% tax', () => {
    const tax = calculateSellTax('1000000000000000000', '100000000000000000', '75000000000000000');
    assert.equal(tax, 25);
});

test('calculateSellTax - 99% tax', () => {
    const tax = calculateSellTax('1000000000000000000', '100000000000000000', '1000000000000000');
    assert.equal(tax, 99);
});

test('getTaxLevel - safe for < 10%', () => {
    const level = getTaxLevel(5);
    assert.equal(level.level, 'safe');
    assert.equal(level.points, 0);
});

test('getTaxLevel - caution for 10-24%', () => {
    const level10 = getTaxLevel(10);
    assert.equal(level10.level, 'caution');
    assert.equal(level10.points, 12);
    
    const level24 = getTaxLevel(24);
    assert.equal(level24.level, 'caution');
    assert.equal(level24.points, 12);
});

test('getTaxLevel - danger for >= 25%', () => {
    const level25 = getTaxLevel(25);
    assert.equal(level25.level, 'danger');
    assert.equal(level25.points, 30);
    
    const level99 = getTaxLevel(99);
    assert.equal(level99.level, 'danger');
    assert.equal(level99.points, 30);
});

test('simulateSellTax - returns expected output on success', async () => {
    const rpc = {
        call: async () => {
            // Mock getAmountsOut result: [amountIn, amountOut]
            return '0x' +
                '0000000000000000000000000000000000000000000000000000000000000020' + // offset
                '0000000000000000000000000000000000000000000000000000000000000002' + // length
                '0000000000000000000000000000000000000000000000056bc75e2d63100000' + // 100000000000000000000
                '00000000000000000000000000000000000000000000000016345785d8a0000'; // 100000000000000000
        }
    };

    const result = await simulateSellTax(rpc, '0x0000000000000000000000000000000000000001', '100000000000000000000');
    assert.equal(result.success, true);
    assert.equal(result.expectedOut, '100000000000000000');
    assert.equal(result.tax, 0);
});

test('simulateSellTax - returns error when call reverts', async () => {
    const rpc = {
        call: async () => {
            throw new Error('execution reverted');
        }
    };

    const result = await simulateSellTax(rpc, '0x0000000000000000000000000000000000000001', '100000000000000000000');
    assert.equal(result.success, false);
    assert.match(result.error, /execution reverted/);
});

test('simulateSellTax - uses USDT path when USDT quote is passed (Task 16)', async () => {
    let seenData;
    const rpc = {
        call: async (method, params) => {
            seenData = params[0].data;
            return '0x' +
                '0000000000000000000000000000000000000000000000000000000000000020' +
                '0000000000000000000000000000000000000000000000000000000000000002' +
                '0000000000000000000000000000000000000000000000056bc75e2d63100000' +
                '00000000000000000000000000000000000000000000000016345785d8a0000';
        }
    };

    const result = await simulateSellTax(
        rpc,
        '0x0000000000000000000000000000000000000001',
        '100000000000000000000',
        '0x55d398326f99059fF775485246999027B3197955' // USDT
    );
    assert.equal(result.success, true);
    // Path must be [token, USDT]: last path address is USDT
    assert.match(seenData, /55d398326f99059ff775485246999027b3197955/i, 'Sell path should end with USDT');
});

console.log('All taxes.js tests passed ✓');
