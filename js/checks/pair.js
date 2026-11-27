/**
 * MintSpector — Shared PancakeSwap V2 pair lookup
 * Tries quote tokens in order: WBNB, USDT, BUSD. First pair found wins.
 * Single source of truth for pair discovery (honeypot, liquidity, tax
 * checks all use this — no per-module copies).
 *
 * NOTE on decimals: on BSC, the Binance-peg USDT uses 18 decimals (like
 * WBNB and BUSD), NOT the 6 decimals of native Ethereum USDT. Verified
 * live: JAGENT/USDT pair reserves + Dexscreener price/liquidity only line
 * up with 18-decimal USDT.
 */

const PANCAKE_FACTORY = '0xcA143Ce32Fe78f1f7019d7d551a6402fC5350c73';
const WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';
const USDT = '0x55d398326f99059fF775485246999027B3197955';
const BUSD = '0xe9e7CEA3DedcA5984780Bafc599bD69ADd087D56';

export const WBNB_ADDRESS = WBNB;
export const USDT_ADDRESS = USDT;
export const BUSD_ADDRESS = BUSD;

/**
 * Quote tokens in lookup priority order, with the simulation buy amount
 * for each (~$90-100 of quote token: 0.1 BNB / 100 USDT / 100 BUSD).
 */
export const QUOTE_TOKENS = [
    { symbol: 'WBNB', address: WBNB, decimals: 18, simAmount: '100000000000000000' },
    { symbol: 'USDT', address: USDT, decimals: 18, simAmount: '100000000000000000000' },
    { symbol: 'BUSD', address: BUSD, decimals: 18, simAmount: '100000000000000000000' },
];

/**
 * Find the PancakeSwap V2 pair for a token against one quote token.
 * @param {Object} rpc - RPC client with call method
 * @param {string} tokenAddress - Token contract address
 * @param {string} quoteAddress - Quote token address
 * @returns {Promise<string|null>} Pair address or null if no pair exists
 */
async function getPairWith(rpc, tokenAddress, quoteAddress) {
    const selector = '0xe6a43905'; // getPair(address,address)

    const params = selector +
        tokenAddress.slice(2).padStart(64, '0') +
        quoteAddress.slice(2).padStart(64, '0');

    const result = await rpc.call('eth_call', [
        { to: PANCAKE_FACTORY, data: params },
        'latest'
    ]);

    const pairAddress = '0x' + result.slice(-40);

    if (pairAddress === '0x0000000000000000000000000000000000000000') {
        return null;
    }

    return pairAddress;
}

/**
 * Find the PancakeSwap V2 pair for a token, trying quote tokens in order
 * (WBNB, then USDT, then BUSD). First pair found wins.
 * Special case: when token IS WBNB, only the WBNB/BUSD pair makes sense
 * (getPair(WBNB, WBNB) is meaningless), so only BUSD is tried.
 * @param {Object} rpc - RPC client with call method
 * @param {string} tokenAddress - Token contract address
 * @returns {Promise<{pairAddress: string, quote: Object}|null>}
 *          { pairAddress, quote: {symbol, address, decimals, simAmount} }
 *          or null if no pair exists against any quote token.
 */
export async function findPair(rpc, tokenAddress) {
    const tokenLower = tokenAddress.toLowerCase();
    const wbnbLower = WBNB.toLowerCase();

    // WBNB itself: only BUSD is a valid quote (WBNB/WBNB does not exist)
    const quotes = (tokenLower === wbnbLower) ? [QUOTE_TOKENS[2]] : QUOTE_TOKENS;

    for (const quote of quotes) {
        const pairAddress = await getPairWith(rpc, tokenAddress, quote.address);
        if (pairAddress) {
            return { pairAddress, quote };
        }
    }

    return null;
}

/**
 * Get PancakeSwap V2 pair address (first quote token with a pair wins).
 * Backward-compatible wrapper around findPair.
 * @param {Object} rpc - RPC client with call method
 * @param {string} tokenAddress - Token contract address
 * @returns {Promise<string|null>} Pair address or null if no pair exists
 */
export async function getPair(rpc, tokenAddress) {
    const found = await findPair(rpc, tokenAddress);
    return found ? found.pairAddress : null;
}
