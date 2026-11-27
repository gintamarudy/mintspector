/**
 * Integration test for RPC client against real BSC network
 * Run with: node tests/rpc.integration.js
 */

import { createRpcClient } from '../js/rpc.js';

async function testRealRpc() {
    console.log('Testing RPC client against real BSC network...\n');
    
    const rpc = createRpcClient();
    
    try {
        // Test 1: Get chain ID
        console.log('Test 1: eth_chainId');
        const chainId = await rpc.call('eth_chainId', []);
        const chainIdDecimal = parseInt(chainId, 16);
        console.log(`✓ Chain ID: ${chainId} (${chainIdDecimal})`);
        
        if (chainIdDecimal !== 56) {
            throw new Error(`Expected chain ID 56 (BSC), got ${chainIdDecimal}`);
        }
        
        // Test 2: Get latest block number
        console.log('\nTest 2: eth_blockNumber');
        const blockNumber = await rpc.call('eth_blockNumber', []);
        const blockDecimal = parseInt(blockNumber, 16);
        console.log(`✓ Latest block: ${blockNumber} (${blockDecimal})`);
        
        // Test 3: Get code (empty address)
        console.log('\nTest 3: eth_getCode (burn address)');
        const code = await rpc.call('eth_getCode', [
            '0x0000000000000000000000000000000000000000',
            'latest'
        ]);
        console.log(`✓ Code: ${code}`);
        
        if (code !== '0x') {
            throw new Error('Expected empty code for burn address');
        }
        
        console.log('\n✅ All integration tests passed!');
        return true;
    } catch (error) {
        console.error('\n❌ Integration test failed:', error.message);
        return false;
    }
}

testRealRpc().then(success => {
    process.exit(success ? 0 : 1);
});
