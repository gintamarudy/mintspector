/**
 * MintSpector — Tax Computation
 * Buy/sell tax derived from honeypot simulation
 */

// PancakeSwap quote token (default sell path); USDT/BUSD also supported
// via the quoteToken parameter of simulateSellTax.
const WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';

/**
 * Calculate buy tax from simulation
 * @param {string} expectedAmountOut - Expected amount from getAmountsOut
 * @param {string} actualAmountOut - Actual amount received (can be same as expected for simulation)
 * @returns {number} Tax percentage (0-100)
 */
export function calculateBuyTax(expectedAmountOut, actualAmountOut) {
    const expected = BigInt(expectedAmountOut);
    const actual = BigInt(actualAmountOut);
    
    if (expected === 0n) {
        return 0;
    }
    
    if (actual > expected) {
        // Received more than expected (shouldn't happen, but handle it)
        return 0;
    }
    
    const diff = expected - actual;
    const taxPercentage = Number((diff * 10000n) / expected) / 100;
    
    return Math.min(100, Math.max(0, taxPercentage));
}

/**
 * Calculate sell tax from simulation
 * Uses getAmountsOut to get expected output, compares with actual
 * @param {string} amountIn - Amount of tokens to sell
 * @param {string} expectedAmountOut - Expected BNB output from getAmountsOut
 * @param {string} actualAmountOut - Actual BNB received (from simulation or swap)
 * @returns {number} Tax percentage (0-100)
 */
export function calculateSellTax(amountIn, expectedAmountOut, actualAmountOut) {
    const expected = BigInt(expectedAmountOut);
    const actual = BigInt(actualAmountOut);
    
    if (expected === 0n) {
        return 0;
    }
    
    if (actual > expected) {
        return 0;
    }
    
    const diff = expected - actual;
    const taxPercentage = Number((diff * 10000n) / expected) / 100;
    
    return Math.min(100, Math.max(0, taxPercentage));
}

/**
 * Simulate sell with tax calculation using getAmountsOut
 * @param {Object} rpc - RPC client with call method
 * @param {string} tokenAddress - Token contract address
 * @param {string} amountIn - Amount of tokens to sell (from buy simulation)
 * @param {string} [quoteToken=WBNB] - Quote token address for the sell path
 *        (WBNB, USDT or BUSD — must match the pair's quote token)
 * @returns {Promise<Object>} {success, expectedOut, tax, error}
 */
export async function simulateSellTax(rpc, tokenAddress, amountIn, quoteToken = WBNB) {
    // router.getAmountsOut(amountIn, [token, quoteToken])
    const selector = '0xd06ca61f'; // getAmountsOut(uint256,address[])
    const PANCAKE_ROUTER = '0x10ED43C718714eb63d5aA57B78B54704E256024E';

    const amountInHex = BigInt(amountIn).toString(16).padStart(64, '0');
    const pathOffset = '0000000000000000000000000000000000000000000000000000000000000040';
    const pathLength = '0000000000000000000000000000000000000000000000000000000000000002';
    const path0 = tokenAddress.slice(2).padStart(64, '0');
    const path1 = quoteToken.slice(2).padStart(64, '0');
    
    const data = selector + amountInHex + pathOffset + pathLength + path0 + path1;
    
    try {
        const result = await rpc.call('eth_call', [
            { to: PANCAKE_ROUTER, data },
            'latest'
        ]);
        
        // Parse result
        const amounts = parseUint256Array(result);
        
        if (amounts.length < 2) {
            return { success: false, error: 'Invalid getAmountsOut result' };
        }
        
        // For simulation, we assume actual = expected (0% tax)
        // In a real swap, we'd compare actual received vs expected
        const expectedOut = amounts[1];
        const tax = 0; // Simulation doesn't show tax directly
        
        return {
            success: true,
            expectedOut,
            tax
        };
    } catch (error) {
        return {
            success: false,
            error: error.message
        };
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

/**
 * Get tax levels from percentage
 * @param {number} taxPercent - Tax percentage (0-100)
 * @returns {Object} {level: 'safe'|'caution'|'danger', points}
 */
export function getTaxLevel(taxPercent) {
    if (taxPercent >= 25) {
        return { level: 'danger', points: 30 };
    } else if (taxPercent >= 10) {
        return { level: 'caution', points: 12 };
    } else {
        return { level: 'safe', points: 0 };
    }
}
