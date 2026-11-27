/**
 * Tests for js/checks/liquidity.js
 * Run with: node tests/liquidity.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { getPair, getReserves, getBnbPrice, getLiquidity, getLiquidityLevel } from '../js/checks/liquidity.js';

test('getPair - returns pair address when exists', async () => {
    const rpc = {
        call: async () => '0x00000000000000000000000058f876857a02d6762e0101bb5c46a8c1ed44dc16'
    };

    const pair = await getPair(rpc, '0x0000000000000000000000000000000000000001');
    assert.equal(pair, '0x58f876857a02d6762e0101bb5c46a8c1ed44dc16');
});

test('getPair - returns null when no pair exists', async () => {
    const rpc = {
        call: async () => '0x0000000000000000000000000000000000000000000000000000000000000000'
    };

    const pair = await getPair(rpc, '0x0000000000000000000000000000000000000001');
    assert.equal(pair, null);
});

test('getReserves - parses reserve0, reserve1, timestamp', async () => {
    const rpc = {
        call: async () => {
            // Mock getReserves result: reserve0, reserve1, blockTimestampLast
            return '0x' +
                '0000000000000000000000000000000000000000000000056bc75e2d63100000' + // 100e18
                '00000000000000000000000000000000000000000000d3c21bcecceda1000000' + // 1000000e18
                '0000000000000000000000000000000000000000000000000000000065a1b2c3'; // timestamp
        }
    };

    const reserves = await getReserves(rpc, '0x0000000000000000000000000000000000000001');
    assert.equal(reserves.reserve0, '100000000000000000000');
    assert.equal(reserves.reserve1, '1000000000000000000000000');
    assert.equal(reserves.blockTimestampLast, 0x65a1b2c3);
});

test('getBnbPrice - returns BNB price in BUSD', async () => {
    const rpc = {
        call: async () => {
            // Mock getAmountsOut result: [1 BNB, ~300 BUSD]
            return '0x' +
                '0000000000000000000000000000000000000000000000000000000000000020' + // offset
                '0000000000000000000000000000000000000000000000000000000000000002' + // length
                '0000000000000000000000000000000000000000000000000de0b6b3a7640000' + // 1 BNB
                '0000000000000000000000000000000000000000000000103c1d94ccd5e00000'; // 300 BUSD (18 decimals)
        }
    };

    const price = await getBnbPrice(rpc);
    // Check that price is approximately 300 BUSD (allow for precision)
    const priceInBusd = Number(BigInt(price)) / 1e18;
    assert.ok(priceInBusd > 299 && priceInBusd < 301, `Expected ~300, got ${priceInBusd}`);
});

test('getLiquidityLevel - danger for < $1000', () => {
    const level = getLiquidityLevel(500);
    assert.equal(level.level, 'danger');
    assert.equal(level.points, 25);
});

test('getLiquidityLevel - caution for $1000-$10000', () => {
    const level5k = getLiquidityLevel(5000);
    assert.equal(level5k.level, 'caution');
    assert.equal(level5k.points, 12);
    
    const level9999 = getLiquidityLevel(9999);
    assert.equal(level9999.level, 'caution');
});

test('getLiquidityLevel - safe for >= $10000', () => {
    const level = getLiquidityLevel(50000);
    assert.equal(level.level, 'safe');
    assert.equal(level.points, 0);
});

test('getLiquidity - returns error when no pair', async () => {
    const rpc = {
        call: async () => '0x0000000000000000000000000000000000000000000000000000000000000000'
    };

    const result = await getLiquidity(rpc, '0x0000000000000000000000000000000000000001');
    assert.equal(result.pair, null);
    assert.equal(result.usdLiquidity, 0);
    assert.match(result.error, /No pair found/);
});

test('getLiquidity - calculates USD liquidity correctly', async () => {
    let callCount = 0;
    const rpc = {
        call: async (method, params) => {
            callCount++;
            
            // getPair
            if (callCount === 1) {
                return '0x00000000000000000000000058f876857a02d6762e0101bb5c46a8c1ed44dc16';
            }
            // getReserves
            else if (callCount === 2) {
                return '0x' +
                    '0000000000000000000000000000000000000000000000056bc75e2d63100000' + // 100 BNB (reserve0)
                    '00000000000000000000000000000000000000000000d3c21bcecceda1000000' + // 1000000 tokens (reserve1)
                    '0000000000000000000000000000000000000000000000000000000065a1b2c3'; // timestamp
            }
            // getBnbPrice (getAmountsOut)
            else if (callCount === 3) {
                return '0x' +
                    '0000000000000000000000000000000000000000000000000000000000000020' +
                    '0000000000000000000000000000000000000000000000000000000000000002' +
                    '0000000000000000000000000000000000000000000000000de0b6b3a7640000' + // 1 BNB
                    '0000000000000000000000000000000000000000000000103c1d94ccd5e00000'; // 300 BUSD
            }
            // token0()
            else if (callCount === 4) {
                return '0x000000000000000000000000bb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c'; // WBNB
            }
            // token1()
            else if (callCount === 5) {
                return '0x0000000000000000000000000000000000000000000000000000000000000001'; // token
            }
        }
    };

    const result = await getLiquidity(rpc, '0x0000000000000000000000000000000000000001');
    
    assert.equal(result.pair, '0x58f876857a02d6762e0101bb5c46a8c1ed44dc16');
    assert.equal(result.bnbReserve, '100000000000000000000'); // 100 BNB
    assert.equal(result.tokenReserve, '1000000000000000000000000'); // 1000000 tokens
    
    // USD liquidity = 2 * 100 BNB * ~300 USD/BNB = ~60000 USD
    // Allow 1% tolerance for BigInt rounding
    assert.ok(Math.abs(result.usdLiquidity - 60000) < 600, 
        `Expected ~60000 USD, got ${result.usdLiquidity}`);
});

test('getLiquidity - WBNB special case (uses WBNB/BUSD pair)', async () => {
    let callCount = 0;
    const rpc = {
        call: async (method, params) => {
            callCount++;
            
            // getPair - should query WBNB/BUSD
            if (callCount === 1) {
                const data = params[0].data;
                assert.match(data, /e9e7cea3dedca5984780bafc599bd69add087d56/i, 'Should query WBNB/BUSD pair');
                return '0x00000000000000000000000058f876857a02d6762e0101bb5c46a8c1ed44dc16';
            }
            // getReserves
            else if (callCount === 2) {
                return '0x' +
                    '0000000000000000000000000000000000000000000000056bc75e2d63100000' + // 100 WBNB (reserve0)
                    '00000000000000000000000000000000000000000000d3c21bcecceda1000000' + // BUSD (reserve1)
                    '0000000000000000000000000000000000000000000000000000000065a1b2c3';
            }
            // getBnbPrice
            else if (callCount === 3) {
                return '0x' +
                    '0000000000000000000000000000000000000000000000000000000000000020' +
                    '0000000000000000000000000000000000000000000000000000000000000002' +
                    '0000000000000000000000000000000000000000000000000de0b6b3a7640000' +
                    '0000000000000000000000000000000000000000000000103c1d94ccd5e00000'; // 300 BUSD
            }
            // token0()
            else if (callCount === 4) {
                return '0x000000000000000000000000bb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c'; // WBNB
            }
            // token1()
            else if (callCount === 5) {
                return '0x000000000000000000000000e9e7CEA3DedcA5984780Bafc599bD69ADd087D56'; // BUSD
            }
        }
    };

    const result = await getLiquidity(rpc, '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c');
    
    assert.equal(result.pair, '0x58f876857a02d6762e0101bb5c46a8c1ed44dc16');
    assert.equal(result.bnbReserve, '100000000000000000000'); // 100 WBNB
    assert.ok(result.usdLiquidity > 0, 'Should calculate liquidity for WBNB/BUSD pair');
});

test('getPair - WBNB uses BUSD pair', async () => {
    const rpc = {
        call: async (method, params) => {
            const data = params[0].data;
            assert.match(data, /e9e7cea3dedca5984780bafc599bd69add087d56/i, 'Should query WBNB/BUSD pair');
            return '0x00000000000000000000000058f876857a02d6762e0101bb5c46a8c1ed44dc16';
        }
    };

    const pair = await getPair(rpc, '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c');
    assert.equal(pair, '0x58f876857a02d6762e0101bb5c46a8c1ed44dc16');
});

// --- Task 16: multi-quote pair lookup (USDT pair, JAGENT-like) ---

test('getLiquidity - USDT pair: USD from stablecoin reserve (18 decimals)', async () => {
    let callCount = 0;
    const usdtReserve = (9647n * 10n ** 18n).toString(16).padStart(64, '0'); // 9,647 USDT
    const tokenReserve = (200500000000n * 10n ** 18n).toString(16).padStart(64, '0'); // 200.5B tokens
    const timestamp = '0000000000000000000000000000000000000000000000000000000065a1b2c3';
    const rpc = {
        call: async (method, params) => {
            callCount++;
            // getPair(token, WBNB) -> no pair
            if (callCount === 1) {
                assert.match(params[0].data, /bb4cdb9cbd36b01bd1cbaebf2de08d9173bc095c/i, 'First lookup should try WBNB');
                return '0x0000000000000000000000000000000000000000000000000000000000000000';
            }
            // getPair(token, USDT) -> JAGENT/USDT pair
            else if (callCount === 2) {
                assert.match(params[0].data, /55d398326f99059ff775485246999027b3197955/i, 'Second lookup should try USDT');
                return '0x000000000000000000000000e6efcdef2b720d1eca2b69edb7ef357725680bea';
            }
            // getReserves (token0=USDT, token1=token)
            else if (callCount === 3) {
                return '0x' + usdtReserve + tokenReserve + timestamp;
            }
            // getBnbPrice (getAmountsOut) — still queried, unused for stable quotes
            else if (callCount === 4) {
                return '0x' +
                    '0000000000000000000000000000000000000000000000000000000000000020' +
                    '0000000000000000000000000000000000000000000000000000000000000002' +
                    '0000000000000000000000000000000000000000000000000de0b6b3a7640000' +
                    '0000000000000000000000000000000000000000000000103c1d94ccd5e00000';
            }
            // token0() -> USDT
            else if (callCount === 5) {
                return '0x00000000000000000000000055d398326f99059fF775485246999027B3197955';
            }
            // token1() -> token
            else if (callCount === 6) {
                return '0x0000000000000000000000008e6442663A4F8C50b6132c68d42A30E7DFE4Ae15';
            }
        }
    };

    const result = await getLiquidity(rpc, '0x8e6442663A4F8C50b6132c68d42A30E7DFE4Ae15');

    assert.equal(result.pair, '0xe6efcdef2b720d1eca2b69edb7ef357725680bea');
    assert.equal(result.quoteSymbol, 'USDT');
    assert.equal(result.quoteAddress, '0x55d398326f99059fF775485246999027B3197955');
    assert.equal(result.quoteReserve, (9647n * 10n ** 18n).toString());
    assert.equal(result.tokenReserve, (200500000000n * 10n ** 18n).toString());
    assert.equal(result.bnbReserve, '0', 'USDT pair has no BNB side');
    // USD liquidity = 2 * 9,647 USDT = 19,294 USD (matches live ~$19,369)
    assert.ok(Math.abs(result.usdLiquidity - 19294) < 1,
        `Expected ~19294 USD, got ${result.usdLiquidity}`);
});

console.log('All liquidity.js tests passed ✓');
