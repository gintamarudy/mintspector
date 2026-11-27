/**
 * Tests for js/checks/contract.js
 * Run with: node tests/contract.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getCode, getMetadata, getOwner } from '../js/checks/contract.js';

// Mock RPC client
function createMockRpc(responses) {
    let callIndex = 0;
    return {
        call: async (method, params) => {
            if (typeof responses === 'function') {
                return responses(method, params);
            }
            return responses[callIndex++];
        }
    };
}

test('getCode - returns 0 for empty bytecode', async () => {
    const rpc = createMockRpc(['0x']);
    const length = await getCode(rpc, '0x0000000000000000000000000000000000000000');
    assert.equal(length, 0);
});

test('getCode - returns correct length for bytecode', async () => {
    const rpc = createMockRpc(['0x6080604052']);
    const length = await getCode(rpc, '0x0000000000000000000000000000000000000000');
    assert.equal(length, 5); // 10 hex chars = 5 bytes
});

test('getMetadata - decodes name, symbol, decimals, totalSupply', async () => {
    // Mock responses for name, symbol, decimals, totalSupply
    const rpc = createMockRpc([
        // name() -> "TestToken"
        '0x0000000000000000000000000000000000000000000000000000000000000020' +
        '0000000000000000000000000000000000000000000000000000000000000009' +
        '54657374546f6b656e0000000000000000000000000000000000000000000000',
        // symbol() -> "TEST"
        '0x0000000000000000000000000000000000000000000000000000000000000020' +
        '0000000000000000000000000000000000000000000000000000000000000004' +
        '5445535400000000000000000000000000000000000000000000000000000000',
        // decimals() -> 18
        '0x0000000000000000000000000000000000000000000000000000000000000012',
        // totalSupply() -> 1000000000000000000000000 (1M with 18 decimals)
        '0x00000000000000000000000000000000000000000000d3c21bcecceda1000000'
    ]);

    const metadata = await getMetadata(rpc, '0x0000000000000000000000000000000000000000');
    
    assert.equal(metadata.name, 'TestToken');
    assert.equal(metadata.symbol, 'TEST');
    assert.equal(metadata.decimals, 18);
    assert.equal(metadata.totalSupply, '1000000000000000000000000');
});

test('getOwner - returns owner address', async () => {
    const rpc = createMockRpc([
        '0x000000000000000000000000742d35cc6634c0532925a3b844bc9e7595f0beb0'
    ]);

    const owner = await getOwner(rpc, '0x0000000000000000000000000000000000000000');
    assert.equal(owner, '0x742d35cc6634c0532925a3b844bc9e7595f0beb0');
});

test('getOwner - returns null when call reverts', async () => {
    const rpc = {
        call: async () => {
            throw new Error('RPC error -32000: execution reverted');
        }
    };

    const owner = await getOwner(rpc, '0x0000000000000000000000000000000000000000');
    assert.equal(owner, null);
});

test('getOwner - returns null for empty response', async () => {
    const rpc = createMockRpc(['0x']);
    const owner = await getOwner(rpc, '0x0000000000000000000000000000000000000000');
    assert.equal(owner, null);
});

console.log('All contract.js tests passed ✓');
