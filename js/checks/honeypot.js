/**
 * MintSpector — Honeypot Simulator
 * Pair lookup + eth_call buy/sell simulation
 *
 * Pair discovery is shared (see ./pair.js): WBNB first, then USDT, then
 * BUSD. The buy/sell path always uses the pair's quote token.
 *
 * NOTE (Task 15, known flaw — see tasks.md): simulateSell() below still
 * transfers from address 0x1, which only works when 0x1 happens to hold
 * the token. That flaw is fixed separately in Task 15; this module's
 * Task 16 changes are limited to the multi-quote pair lookup.
 */

// PancakeSwap V2 addresses on BSC
const PANCAKE_ROUTER = '0x10ED43C718714eb63d5aA57B78B54704E256024E';
const WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';

import { findPair, getPair, QUOTE_TOKENS } from './pair.js';

// Re-export for backward compatibility (tests + other modules import it here)
export { getPair };

/**
 * Simulate buy: get amounts out for quote token -> token
 * @param {Object} rpc - RPC client with call method
 * @param {string} tokenAddress - Token contract address
 * @param {Object} [quote=QUOTE_TOKENS[0]] - Quote token config
 *        {symbol, address, decimals, simAmount}
 * @param {string} [amountIn=quote.simAmount] - Amount of quote token to swap
 *        (in the quote token's smallest unit, as string)
 * @returns {Promise<Object>} {success, amountOut, amountIn, error}
 */
export async function simulateBuy(rpc, tokenAddress, quote = QUOTE_TOKENS[0], amountIn = quote.simAmount) {
    // router.getAmountsOut(amountIn, [quote, token])
    const selector = '0xd06ca61f'; // getAmountsOut(uint256,address[])

    // Encode parameters:
    // - amountIn (uint256, 32 bytes)
    // - path array offset (32 bytes)
    // - path array length (32 bytes)
    // - path[0] = quote token (32 bytes)
    // - path[1] = token (32 bytes)
    const amountInHex = BigInt(amountIn).toString(16).padStart(64, '0');
    const pathOffset = '0000000000000000000000000000000000000000000000000000000000000040';
    const pathLength = '0000000000000000000000000000000000000000000000000000000000000002';
    const path0 = quote.address.slice(2).padStart(64, '0');
    const path1 = tokenAddress.slice(2).padStart(64, '0');

    const data = selector + amountInHex + pathOffset + pathLength + path0 + path1;

    try {
        const result = await rpc.call('eth_call', [
            { to: PANCAKE_ROUTER, data },
            'latest'
        ]);

        // Parse result: array of uint256 values
        // Result format: offset (32 bytes) + length (32 bytes) + amounts[0] + amounts[1]
        const amounts = parseUint256Array(result);

        if (amounts.length < 2) {
            return { success: false, error: 'Invalid getAmountsOut result' };
        }

        return {
            success: true,
            amountOut: amounts[1],
            amountIn: amounts[0]
        };
    } catch (error) {
        return {
            success: false,
            error: error.message
        };
    }
}

/**
 * Simulate sell: transfer tokens from simulated buyer and check if it succeeds
 * @param {Object} rpc - RPC client with call method
 * @param {string} tokenAddress - Token contract address
 * @param {string} pairAddress - Pair address
 * @param {string} amountOut - Amount of tokens to sell (from buy simulation)
 * @param {string} fromAddress - Simulated buyer address
 * @returns {Promise<Object>} {success, error}
 */
export async function simulateSell(rpc, tokenAddress, pairAddress, amountOut, fromAddress = '0x0000000000000000000000000000000000000001') {
    // token.transfer(pair, amountOut) from simulated buyer
    const selector = '0xa9059cbb'; // transfer(address,uint256)

    const recipient = pairAddress.slice(2).padStart(64, '0');
    const amount = BigInt(amountOut).toString(16).padStart(64, '0');

    const data = selector + recipient + amount;

    try {
        const result = await rpc.call('eth_call', [
            { to: tokenAddress, from: fromAddress, data },
            'latest'
        ]);

        // Success if call doesn't revert
        // Result should be 0x0000...0001 (true) for successful transfer
        return {
            success: true,
            result
        };
    } catch (error) {
        return {
            success: false,
            error: error.message
        };
    }
}

/**
 * Run full honeypot simulation: check pair, simulate buy, simulate sell
 * Special case: when token IS WBNB, honeypot check is not applicable
 * @param {Object} rpc - RPC client with call method
 * @param {string} tokenAddress - Token contract address
 * @returns {Promise<Object>} {hasPair, pairAddress, quoteSymbol, quoteAddress,
 *          buySuccess, sellSuccess, buyAmount, sellError}
 */
export async function checkHoneypot(rpc, tokenAddress) {
    // Special case: if token IS WBNB, honeypot check is not applicable
    const tokenLower = tokenAddress.toLowerCase();
    const wbnbLower = WBNB.toLowerCase();

    if (tokenLower === wbnbLower) {
        return {
            hasPair: false,
            pairAddress: null,
            buySuccess: false,
            sellSuccess: false,
            isWbnb: true,
            error: 'Not applicable — token is WBNB itself'
        };
    }

    // Step 1: Check if pair exists (WBNB first, then USDT, then BUSD)
    const found = await findPair(rpc, tokenAddress);

    if (!found) {
        return {
            hasPair: false,
            pairAddress: null,
            buySuccess: false,
            sellSuccess: false,
            error: 'No PancakeSwap pair found'
        };
    }

    const { pairAddress, quote } = found;

    // Step 2: Simulate buy (quote token -> token)
    const buyResult = await simulateBuy(rpc, tokenAddress, quote);

    if (!buyResult.success) {
        return {
            hasPair: true,
            pairAddress,
            quoteSymbol: quote.symbol,
            quoteAddress: quote.address,
            buySuccess: false,
            sellSuccess: false,
            error: `Buy simulation failed: ${buyResult.error}`
        };
    }

    // Step 3: Simulate sell
    const sellResult = await simulateSell(rpc, tokenAddress, pairAddress, buyResult.amountOut);

    return {
        hasPair: true,
        pairAddress,
        quoteSymbol: quote.symbol,
        quoteAddress: quote.address,
        buySuccess: true,
        buyAmountIn: buyResult.amountIn,
        buyAmountOut: buyResult.amountOut,
        sellSuccess: sellResult.success,
        sellError: sellResult.error
    };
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

    // Skip offset (32 bytes) and get length (32 bytes)
    const length = parseInt(data.slice(64, 128), 16);

    // Parse each uint256 (32 bytes each)
    const result = [];
    for (let i = 0; i < length; i++) {
        const start = 128 + i * 64;
        const end = start + 64;
        const value = BigInt('0x' + data.slice(start, end)).toString();
        result.push(value);
    }

    return result;
}
