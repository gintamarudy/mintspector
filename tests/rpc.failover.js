/**
 * Failover test: Force endpoint 1 to fail, verify scan still succeeds
 * This test modifies the RPC client to inject a failure on first endpoint
 * Run with: node tests/rpc.failover.js
 */

import { createRpcClient } from '../js/rpc.js';

async function testFailover() {
    console.log('Testing RPC failover — forcing endpoint 1 to fail...\n');
    
    // Wrap fetch to inject failure on first endpoint
    const originalFetch = global.fetch;
    let callCount = 0;
    
    global.fetch = async function(url, options) {
        callCount++;
        
        // Force first endpoint (bsc.publicnode.com) to fail
        if (url.includes('bsc.publicnode.com')) {
            console.log(`❌ Endpoint 1 (${url}): injecting failure`);
            throw new Error('Simulated network failure');
        }
        
        console.log(`✓ Trying endpoint: ${url}`);
        return originalFetch(url, options);
    };
    
    const rpc = createRpcClient();
    
    try {
        // This should fail on endpoint 1 but succeed on endpoint 2 or 3
        console.log('Calling eth_chainId with forced endpoint 1 failure...\n');
        const chainId = await rpc.call('eth_chainId', []);
        const chainIdDecimal = parseInt(chainId, 16);
        
        console.log(`\n✅ Failover succeeded!`);
        console.log(`   Chain ID: ${chainId} (${chainIdDecimal})`);
        console.log(`   Total fetch attempts: ${callCount}`);
        
        if (callCount < 2) {
            throw new Error('Expected at least 2 fetch attempts (endpoint 1 fail + endpoint 2 success)');
        }
        
        if (chainIdDecimal !== 56) {
            throw new Error(`Expected chain ID 56 (BSC), got ${chainIdDecimal}`);
        }
        
        console.log('\n✅ Failover test passed: endpoint 1 failed, scan still succeeded!');
        
        // Restore original fetch
        global.fetch = originalFetch;
        return true;
    } catch (error) {
        console.error('\n❌ Failover test failed:', error.message);
        global.fetch = originalFetch;
        return false;
    }
}

testFailover().then(success => {
    process.exit(success ? 0 : 1);
});
