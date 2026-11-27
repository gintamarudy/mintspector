/**
 * MintSpector — Liquidity Reader
 * Pair, reserves, BNB price, USD value
 *
 * Pair discovery is shared (see ./pair.js): WBNB first, then USDT, then
 * BUSD. USD liquidity is computed from the pair's quote-token reserve:
 * WBNB quote → 2 × BNB reserve × BNB price; USDT/BUSD quote → 2 × quote
 * reserve (stablecoins ≈ $1; all three quotes use 18 decimals on BSC).
 */

const PANCAKE_ROUTER = '0x10ED43C718714eb63d5aA57B78B54704E256024E';
const WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';
const BUSD = '0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56';

import { findPair, getPair } from './pair.js';

// Re-export for backward compatibility (tests + other modules import it here)
export { getPair };

/**
 * Get reserves from a pair
 * @param {Object} rpc - RPC client with call method
 * @param {string} pairAddress - Pair contract address
 * @returns {Promise<Object>} {reserve0, reserve1, blockTimestampLast}
 */
export async function getReserves(rpc, pairAddress) {
    const selector = '0x0902f1ac'; // getReserves()

    const result = await rpc.call('eth_call', [
        { to: pairAddress, data: selector },
        'latest'
    ]);

    // Parse result: 3 uint256 values (reserve0, reserve1, blockTimestampLast)
    const data = result.slice(2);

    const reserve0 = BigInt('0x' + data.slice(0, 64)).toString();
    const reserve1 = BigInt('0x' + data.slice(64, 128)).toString();
    const blockTimestampLast = parseInt(data.slice(128, 192), 16);

    return {
        reserve0,
        reserve1,
        blockTimestampLast
    };
}

/**
 * Get BNB price in USD via PancakeSwap Router
 * @param {Object} rpc - RPC client with call method
 * @returns {Promise<string>} BNB price in USD (as string to preserve precision)
 */
export async function getBnbPrice(rpc) {
    // getAmountsOut(1 BNB, [WBNB, BUSD])
    const selector = '0xd06ca61f'; // getAmountsOut(uint256,address[])

    const amountIn = '1000000000000000000'; // 1 BNB in wei
    const amountInHex = BigInt(amountIn).toString(16).padStart(64, '0');
    const pathOffset = '0000000000000000000000000000000000000000000000000000000000000040';
    const pathLength = '0000000000000000000000000000000000000000000000000000000000000002';
    const path0 = WBNB.slice(2).padStart(64, '0');
    const path1 = BUSD.slice(2).padStart(64, '0');

    const data = selector + amountInHex + pathOffset + pathLength + path0 + path1;

    const result = await rpc.call('eth_call', [
        { to: PANCAKE_ROUTER, data },
        'latest'
    ]);

    // Parse result
    const amounts = parseUint256Array(result);

    if (amounts.length < 2) {
        throw new Error('Invalid getAmountsOut result for BNB price');
    }

    // amounts[1] is BUSD output for 1 BNB (18 decimals)
    return amounts[1];
}

/**
 * Get token order in pair (token0 or token1)
 * @param {Object} rpc - RPC client with call method
 * @param {string} pairAddress - Pair contract address
 * @returns {Promise<Object>} {token0, token1}
 */
export async function getToken0Token1(rpc, pairAddress) {
    const selector0 = '0x0dfe1681'; // token0()
    const selector1 = '0xd21220a7'; // token1()

    const [result0, result1] = await Promise.all([
        rpc.call('eth_call', [{ to: pairAddress, data: selector0 }, 'latest']),
        rpc.call('eth_call', [{ to: pairAddress, data: selector1 }, 'latest'])
    ]);

    const token0 = '0x' + result0.slice(-40);
    const token1 = '0x' + result1.slice(-40);

    return { token0, token1 };
}

/**
 * Get liquidity info for a token
 * Pair found via shared lookup (WBNB, then USDT, then BUSD).
 * Special case: when token IS WBNB, reads WBNB/BUSD pair.
 * @param {Object} rpc - RPC client with call method
 * @param {string} tokenAddress - Token contract address
 * @returns {Promise<Object>} {pair, quoteSymbol, quoteAddress, quoteReserve,
 *          usdLiquidity, bnbPrice, bnbReserve, tokenReserve}
 */
export async function getLiquidity(rpc, tokenAddress) {
    // Get pair (shared lookup: WBNB first, then USDT, then BUSD)
    const found = await findPair(rpc, tokenAddress);

    if (!found) {
        return {
            pair: null,
            usdLiquidity: 0,
            bnbPrice: '0',
            bnbReserve: '0',
            tokenReserve: '0',
            error: 'No pair found'
        };
    }

    const { pairAddress, quote } = found;

    // Check if token is WBNB
    const tokenLower = tokenAddress.toLowerCase();
    const wbnbLower = WBNB.toLowerCase();
    const isWbnb = (tokenLower === wbnbLower);

    // Get reserves and BNB price in parallel
    const [reserves, bnbPriceWei, tokens] = await Promise.all([
        getReserves(rpc, pairAddress),
        getBnbPrice(rpc),
        getToken0Token1(rpc, pairAddress)
    ]);

    // Split reserves into quote-token reserve and scanned-token reserve
    let quoteReserve, tokenReserve;

    if (tokens.token0.toLowerCase() === quote.address.toLowerCase()) {
        quoteReserve = reserves.reserve0;
        tokenReserve = reserves.reserve1;
    } else if (tokens.token1.toLowerCase() === quote.address.toLowerCase()) {
        quoteReserve = reserves.reserve1;
        tokenReserve = reserves.reserve0;
    } else {
        // Pair doesn't contain the quote token (shouldn't happen with our
        // findPair logic — the factory only returns pairs of the two tokens)
        return {
            pair: pairAddress,
            quoteSymbol: quote.symbol,
            quoteAddress: quote.address,
            usdLiquidity: 0,
            bnbPrice: bnbPriceWei,
            bnbReserve: '0',
            tokenReserve: '0',
            error: 'Pair does not contain quote token'
        };
    }

    // bnbReserve (backward compat): WBNB reserve in the pair, or '0' when
    // the pair has no WBNB side (USDT/BUSD quote; or WBNB-as-token case
    // where the scanned token itself is the WBNB side).
    let bnbReserve = '0';
    if (quote.symbol === 'WBNB') {
        bnbReserve = quoteReserve;
    } else if (isWbnb) {
        bnbReserve = tokenReserve;
    }

    // Calculate USD liquidity from the quote-token reserve.
    // WBNB quote: USD = 2 × BNB reserve × BNB price
    //   (bnbReserve in wei, bnbPriceWei in BUSD wei, both 18 decimals)
    // Stablecoin quote (USDT/BUSD, 18 decimals on BSC): USD = 2 × reserve
    let usdLiquidity;
    if (quote.symbol === 'WBNB') {
        const bnbReserveBigInt = BigInt(quoteReserve);
        const bnbPriceBigInt = BigInt(bnbPriceWei);
        const usdLiquidityWei = (bnbReserveBigInt * bnbPriceBigInt * 2n) / (10n ** 18n);
        usdLiquidity = Number(usdLiquidityWei) / 1e18;
    } else {
        const quoteReserveBigInt = BigInt(quoteReserve);
        const decimals = BigInt(quote.decimals);
        const usdLiquidityRaw = (quoteReserveBigInt * 2n) / (10n ** decimals);
        usdLiquidity = Number(usdLiquidityRaw);
    }

    return {
        pair: pairAddress,
        quoteSymbol: quote.symbol,
        quoteAddress: quote.address,
        quoteReserve,
        usdLiquidity,
        bnbPrice: bnbPriceWei,
        bnbReserve,
        tokenReserve
    };
}

/**
 * Get liquidity level from USD value
 * @param {number} usdLiquidity - Liquidity in USD
 * @returns {Object} {level: 'safe'|'caution'|'danger', points}
 */
export function getLiquidityLevel(usdLiquidity) {
    if (usdLiquidity < 1000) {
        return { level: 'danger', points: 25 };
    } else if (usdLiquidity < 10000) {
        return { level: 'caution', points: 12 };
    } else {
        return { level: 'safe', points: 0 };
    }
}

/**
 * Parse uint256 array from eth_call result
 * @param {string} hex - Hex string from eth_call
 * @returns {string[]} Array of uint256 values as strings
 */
function parseUint256Array(hex) {
    if (!hex || hex === '0x') {
        return [];
    }

    const data = hex.slice(2);
    const length = parseInt(data.slice(64, 128), 16);

    const result = [];
    for (let i = 0; i < length; i++) {
        const start = 128 + i * 64;
        const end = start + 64;
        const value = BigInt('0x' + data.slice(start, end)).toString();
        result.push(value);
    }

    return result;
}
