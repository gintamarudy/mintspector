/**
 * Tests for js/rpc.js — rotating BSC RPC client
 * Run with: node --test tests/rpc.test.js
 */

import { test, mock } from 'node:test';
import assert from 'node:assert';

// Mock fetch for testing
const originalFetch = global.fetch;

test('RPC client failover — endpoint 1 fails, endpoint 2 succeeds', async () => {
    let callCount = 0;
    
    // Mock fetch to fail first endpoint, succeed on second
    global.fetch = mock.fn(async (url, options) => {
        callCount++;
        
        if (callCount === 1) {
            // First call (endpoint 1) times out
            throw new Error('Network timeout');
        }
        
        // Parse the request to get the ID
        const body = JSON.parse(options.body);
        
        // Second call (endpoint 2) succeeds
        return {
            ok: true,
            json: async () => ({
                jsonrpc: '2.0',
                id: body.id,
                result: '0x38' // BSC chain ID = 56 = 0x38
            })
        };
    });
    
    // Import the RPC module after mocking fetch
    const { createRpcClient } = await import('../js/rpc.js');
    const rpc = createRpcClient();
    
    // Call should succeed despite first endpoint failing
    const result = await rpc.call('eth_chainId', []);
    
    assert.strictEqual(result, '0x38', 'Should return chain ID from second endpoint');
    assert.strictEqual(callCount, 2, 'Should have tried 2 endpoints');
    
    // Restore original fetch
    global.fetch = originalFetch;
});

test('RPC client — all endpoints fail', async () => {
    // Mock fetch to always fail
    global.fetch = mock.fn(async () => {
        throw new Error('Network error');
    });
    
    const { createRpcClient } = await import('../js/rpc.js');
    const rpc = createRpcClient();
    
    // Should throw after all endpoints fail
    await assert.rejects(
        async () => await rpc.call('eth_chainId', []),
        /All RPC endpoints failed/,
        'Should throw when all endpoints fail'
    );
    
    // Restore original fetch
    global.fetch = originalFetch;
});

test('RPC client — successful call on first endpoint', async () => {
    let callCount = 0;
    
    global.fetch = mock.fn(async (url, options) => {
        callCount++;
        const body = JSON.parse(options.body);
        return {
            ok: true,
            json: async () => ({
                jsonrpc: '2.0',
                id: body.id,
                result: '0x1' // block number 1
            })
        };
    });
    
    const { createRpcClient } = await import('../js/rpc.js');
    const rpc = createRpcClient();
    
    const result = await rpc.call('eth_blockNumber', []);
    
    assert.strictEqual(result, '0x1', 'Should return block number');
    assert.strictEqual(callCount, 1, 'Should only call first endpoint');
    
    // Restore original fetch
    global.fetch = originalFetch;
});

test('RPC client — handles RPC error response', async () => {
    global.fetch = mock.fn(async (url, options) => {
        const body = JSON.parse(options.body);
        return {
            ok: true,
            json: async () => ({
                jsonrpc: '2.0',
                id: body.id,
                error: {
                    code: -32602,
                    message: 'Invalid params'
                }
            })
        };
    });
    
    const { createRpcClient } = await import('../js/rpc.js');
    const rpc = createRpcClient();
    
    await assert.rejects(
        async () => await rpc.call('eth_call', []),
        /Invalid params/,
        'Should throw on RPC error response'
    );
    
    // Restore original fetch
    global.fetch = originalFetch;
});
