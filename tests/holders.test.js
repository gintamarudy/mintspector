/**
 * Tests for js/checks/holders.js
 * Run with: node tests/holders.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getBalance, getTotalSupply, getHolderConcentration, getConcentrationLevel } from '../js/checks/holders.js';

test('getBalance - returns balance for address', async () => {
    const rpc = {
        call: async () => '0x0000000000000000000000000000000000000000000000056bc75e2d63100000' // 100e18
    };

    const balance = await getBalance(rpc, '0x0000000000000000000000000000000000000001', '0x0000000000000000000000000000000000000002');
    assert.equal(balance, '100000000000000000000');
});

test('getBalance - returns 0 when call fails', async () => {
    const rpc = {
        call: async () => {
            throw new Error('execution reverted');
        }
    };

    const balance = await getBalance(rpc, '0x0000000000000000000000000000000000000001', '0x0000000000000000000000000000000000000002');
    assert.equal(balance, '0');
});

test('getTotalSupply - returns total supply', async () => {
    const rpc = {
        call: async () => '0x00000000000000000000000000000000000000000000d3c21bcecceda1000000' // 1000000e18
    };

    const supply = await getTotalSupply(rpc, '0x0000000000000000000000000000000000000001');
    assert.equal(supply, '1000000000000000000000000');
});

test('getHolderConcentration - calculates concentration correctly', async () => {
    let callCount = 0;
    const rpc = {
        call: async (method, params) => {
            callCount++;
            
            // totalSupply
            if (callCount === 1) {
                return '0x00000000000000000000000000000000000000000000d3c21bcecceda1000000'; // 1000000e18
            }
            // owner balance (30%)
            else if (callCount === 2) {
                return '0x000000000000000000000000000000000000000000003f870857a3e0e3800000'; // 300000e18
            }
            // pair balance (20%)
            else if (callCount === 3) {
                return '0x0000000000000000000000000000000000000000000029A2241AF62C009C0000'; // 200000e18
            }
            // burn addresses (all 0)
            else {
                return '0x0000000000000000000000000000000000000000000000000000000000000000';
            }
        }
    };

    const result = await getHolderConcentration(
        rpc,
        '0x0000000000000000000000000000000000000001',
        '0x0000000000000000000000000000000000000002', // owner
        '0x0000000000000000000000000000000000000003'  // pair
    );
    
    assert.equal(result.partial, true);
    assert.equal(result.totalSupply, '1000000000000000000000000');
    
    // owner + pair = 50%
    assert.ok(Math.abs(result.concentration - 50) < 1, 
        `Expected ~50% concentration, got ${result.concentration}%`);
});

test('getHolderConcentration - handles zero total supply', async () => {
    const rpc = {
        call: async () => '0x0000000000000000000000000000000000000000000000000000000000000000'
    };

    const result = await getHolderConcentration(
        rpc,
        '0x0000000000000000000000000000000000000001',
        null,
        null
    );
    
    assert.equal(result.concentration, 0);
    assert.equal(result.totalSupply, '0');
    assert.match(result.error, /Total supply is 0/);
});

test('getHolderConcentration - handles null owner and pair', async () => {
    let callCount = 0;
    const rpc = {
        call: async () => {
            callCount++;
            
            // totalSupply
            if (callCount === 1) {
                return '0x00000000000000000000000000000000000000000000d3c21bcecceda1000000'; // 1000000e18
            }
            // burn addresses (all 0)
            else {
                return '0x0000000000000000000000000000000000000000000000000000000000000000';
            }
        }
    };

    const result = await getHolderConcentration(
        rpc,
        '0x0000000000000000000000000000000000000001',
        null,
        null
    );
    
    assert.equal(result.concentration, 0);
    assert.equal(result.ownerBalance, '0');
    assert.equal(result.pairBalance, '0');
});

test('getHolderConcentration - includes burn addresses', async () => {
    let callCount = 0;
    const rpc = {
        call: async () => {
            callCount++;
            
            // totalSupply
            if (callCount === 1) {
                return '0x00000000000000000000000000000000000000000000d3c21bcecceda1000000'; // 1000000e18
            }
            // burn address 1 (10%)
            else if (callCount === 2) {
                return '0x0000000000000000000000000000000000000000000014D1120D7B1600000000'; // 100000e18
            }
            // burn addresses 2 and 3 (0)
            else {
                return '0x0000000000000000000000000000000000000000000000000000000000000000';
            }
        }
    };

    const result = await getHolderConcentration(
        rpc,
        '0x0000000000000000000000000000000000000001',
        null,
        null
    );
    
    // 10% in burn
    assert.ok(Math.abs(result.concentration - 10) < 1, 
        `Expected ~10% concentration, got ${result.concentration}%`);
});

test('getConcentrationLevel - safe for <= 50%', () => {
    const level30 = getConcentrationLevel(30);
    assert.equal(level30.level, 'safe');
    assert.equal(level30.points, 0);
    
    const level50 = getConcentrationLevel(50);
    assert.equal(level50.level, 'safe');
});

test('getConcentrationLevel - caution for > 50%', () => {
    const level60 = getConcentrationLevel(60);
    assert.equal(level60.level, 'caution');
    assert.equal(level60.points, 12);
    
    const level90 = getConcentrationLevel(90);
    assert.equal(level90.level, 'caution');
});

console.log('All holders.js tests passed ✓');
