/**
 * MintSpector — Honeypot Simulator
 * Pair lookup + eth_call buy/sell simulation
 */

// PancakeSwap V2 addresses on BSC
const PANCAKE_FACTORY = '0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73';
const PANCAKE_ROUTER = '0x10ED43C718714eb63d5aA57B78B54704E256024E';
const WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';
const BUSD = '0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56';

/**
 * Find PancakeSwap V2 pair for token/WBNB
 * Special case: when token IS WBNB, use WBNB/BUSD pair instead
 * @param {Object} rpc - RPC client with call method
 * @param {string} tokenAddress - Token contract address
 * @returns {Promise<string|null>} Pair address or null if no pair exists
 */
export async function getPair(rpc, tokenAddress) {
    // Special case: if token IS WBNB, use WBNB/BUSD pair
    const tokenLower = tokenAddress.toLowerCase();
    const wbnbLower = WBNB.toLowerCase();
    
    const pairedToken = (tokenLower === wbnbLower) ? BUSD : WBNB;
    
    // factory.getPair(token, pairedToken)
    const selector = '0xe6a43905'; // getPair(address,address)
    
    // Encode parameters: token address and paired token address (padded to 32 bytes each)
    const params = selector +
        tokenAddress.slice(2).padStart(64, '0') +
        pairedToken.slice(2).padStart(64, '0');
    
    const result = await rpc.call('eth_call', [
        { to: PANCAKE_FACTORY, data: params },
        'latest'
    ]);
    
    // Extract address from result
    const pairAddress = '0x' + result.slice(-40);
    
    // Zero address = no pair exists
    if (pairAddress === '0x0000000000000000000000000000000000000000') {
        return null;
    }
    
    return pairAddress;
}

/**
 * Simulate buy: get amounts out for BNB -> token
 * @param {Object} rpc - RPC client with call method
 * @param {string} tokenAddress - Token contract address
 * @param {string} amountIn - Amount of BNB to swap (in wei, as string)
 * @returns {Promise<Object>} {success, amountOut, error}
 */
export async function simulateBuy(rpc, tokenAddress, amountIn = '100000000000000000') {
    // router.getAmountsOut(amountIn, [WBNB, token])
    const selector = '0xd06ca61f'; // getAmountsOut(uint256,address[])
    
    // Encode parameters:
    // - amountIn (uint256, 32 bytes)
    // - path array offset (32 bytes)
    // - path array length (32 bytes)
    // - path[0] = WBNB (32 bytes)
    // - path[1] = token (32 bytes)
    const amountInHex = BigInt(amountIn).toString(16).padStart(64, '0');
    const pathOffset = '0000000000000000000000000000000000000000000000000000000000000040';
    const pathLength = '0000000000000000000000000000000000000000000000000000000000000002';
    const path0 = WBNB.slice(2).padStart(64, '0');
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
 * @returns {Promise<Object>} {hasPair, pairAddress, buySuccess, sellSuccess, buyAmount, sellError}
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
    
    // Step 1: Check if pair exists
    const pairAddress = await getPair(rpc, tokenAddress);
    
    if (!pairAddress) {
        return {
            hasPair: false,
            pairAddress: null,
            buySuccess: false,
            sellSuccess: false,
            error: 'No PancakeSwap pair found'
        };
    }
    
    // Step 2: Simulate buy
    const buyResult = await simulateBuy(rpc, tokenAddress);
    
    if (!buyResult.success) {
        return {
            hasPair: true,
            pairAddress,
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
