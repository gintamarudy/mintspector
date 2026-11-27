/**
 * MintSpector — Honeypot Simulator (Task 15 rewrite)
 * Pair lookup + eth_call buy/sell simulation of the REAL sell path.
 *
 * The old simulateSell() transferred from address 0x1, which only
 * works when 0x1 happens to hold the token — ANY token not held by 0x1
 * was accused of being a honeypot (+40). Proven live 27 Nov 2026
 * (AGC transfer-from-0x1 reverts even for 1 wei; CAKE succeeds).
 * Even the SQUID catch was luck (0x1 holds no SQUID), not a correct
 * simulation.
 *
 * The new simulation mimics a real seller (balance + router allowance)
 * and eth_calls the FULL PancakeSwap V2 router swap from that seller:
 *
 *  1. Holder-based (no state overrides): find a real holder with
 *     balance >= sell amount and router allowance >= sell amount —
 *     the token contract itself, recent buyers (Transfer logs from the
 *     pair), or recent approvers (Approval logs to the router).
 *  2. State-override fallback (dead address as seller — dead holds
 *     almost every token): discover the _balances slot by READ-based
 *     scan (eth_getStorageAt pair-key vs pair reserve, slots 0..128;
 *     proven live: AGC 0, CAKE 1, SQUID 101), or by override-probe
 *     (slots 0..8, catches reflection-style _rOwned, e.g. JAGENT 0).
 *     Allowance slot = balances+1 (validated by transferFrom; retry
 *     +2/+3 on allowance errors). Override dead's allowance via the
 *     3-param eth_call stateDiff; if dead holds 0, override BOTH
 *     balance and allowance for 0x1.
 *
 * Inconclusive (no holder, no slot, RPC failure, buy-sim failure)
 * returns conclusive=false and +0 — NEVER +40. Only a PROVEN sell
 * revert from a valid seller fires the honeypot flag.
 *
 * Live proof (28 Nov 2026, exp16/exp17): SQUID IS SELLABLE today —
 * full router swap from dead returns 0.099484 BNB for 40.6 SQUID.
 * Its old +40 was a false positive. The honest sim gives SQUID +0.
 *
 * Pair discovery is shared (see ./pair.js): WBNB first, then USDT,
 * then BUSD. The buy/sell path always uses the pair's quote token.
 */

// PancakeSwap V2 addresses on BSC
const PANCAKE_ROUTER = '0x10ED43C718714eb63d5aA57B78B54704E256024E';
const WBNB = '0xbb4CdB9CBd36B01bD1cBaEBF2De08d9173bc095c';
const DEAD = '0x000000000000000000000000000000000000dEaD';
const SIMULATED_BUYER = '0x0000000000000000000000000000000000000001';

// Event topics
export const TRANSFER_TOPIC = '0xddf252ad1be2c89b69c2b068fc378daa952ba7f163c4a11628f55a4df523b3ef';
export const APPROVAL_TOPIC = '0x8c5be1e5ebec7d5bd14f71427d1e84f3dd0314c0f7b2291e5b200ac8c7c3b925';

// Selectors
const SEL_GET_AMOUNTS_OUT = '0xd06ca61f';
const SEL_BALANCE_OF = '0x70a08231';
const SEL_ALLOWANCE = '0xdd62ed3e';
const SEL_TRANSFER_FROM = '0x23b872dd';
const SEL_GET_RESERVES = '0x0902f1ac';
const SEL_TOKEN0 = '0x0dfe1681';
const SEL_SWAP_TOKENS_FOR_ETH = '0x791ac947'; // swapExactTokensForETHSupportingFeeOnTransferTokens
const SEL_SWAP_TOKENS_FOR_TOKENS = '0x5c11d795'; // swapExactTokensForTokensSupportingFeeOnTransferTokens

// Holder search bounds (keeps the scan fast; log ranges stay inside
// public-node limits)
const MAX_HOLDER_CANDIDATES = 10;
const MAX_SELLERS_TO_TRY = 3;
const TRANSFER_LOG_BLOCKS = 5000;
const APPROVAL_LOG_BLOCKS = 20000;
const APPROVAL_LOG_CHUNK = 10000;

// Allowance-slot validation retries (balances+1, +2, +3)
const ALLOWANCE_SLOT_TRIES = 3;
// Reflection-slot probe range
const REFLECTION_PROBE_SLOTS = 8;

import { findPair, getPair, QUOTE_TOKENS } from './pair.js';
import { keccak256Hex } from './keccak.js';

// Re-export for backward compatibility (tests + other modules import it here)
export { getPair };

// ---------------------------------------------------------------------------
// Encoding helpers
// ---------------------------------------------------------------------------

function encAddr(a) {
    return a.slice(2).toLowerCase().padStart(64, '0');
}

function encUint(n) {
    return BigInt(n).toString(16).padStart(64, '0');
}

function parseUint(hex, offset = 0) {
    return BigInt('0x' + hex.slice(2 + offset * 64, 2 + (offset + 1) * 64));
}

// ---------------------------------------------------------------------------
// Revert classification
// ---------------------------------------------------------------------------

// Allowance / balance errors mean the SELLER (or the assumed slot) is
// wrong — NOT that the token blocks selling. These are never honeypot
// proof.
function isAllowanceOrBalanceError(msg) {
    return /allowance|exceeds balance|insufficient.*balance|ERC20InsufficientBalance|ERC20InsufficientAllowance/i.test(msg || '');
}

// The router's generic wrapper hides the real reason — ambiguous, so
// it is never honeypot proof on its own.
function isAmbiguousRevert(msg) {
    return /TRANSFER_FROM_FAILED/i.test(msg || '');
}

// ---------------------------------------------------------------------------
// Low-level reads
// ---------------------------------------------------------------------------

async function callUint(rpc, to, data, from) {
    const tx = { to, data };
    if (from) tx.from = from;
    const result = await rpc.call('eth_call', [tx, 'latest']);
    if (!result || result === '0x') return 0n;
    return BigInt(result);
}

async function balanceOf(rpc, token, holder) {
    return callUint(rpc, token, SEL_BALANCE_OF + encAddr(holder));
}

async function allowance(rpc, token, owner, spender) {
    return callUint(rpc, token, SEL_ALLOWANCE + encAddr(owner) + encAddr(spender));
}

// ---------------------------------------------------------------------------
// Storage-slot discovery
// ---------------------------------------------------------------------------

// keccak256(abi.encode(key, slot)) — storage key of mapping[key] at slot
function mappingKey(keyHex, slot) {
    return keccak256Hex(encAddr(keyHex) + encUint(slot));
}

// keccak256(abi.encode(spender, keccak256(abi.encode(owner, slot))))
// — storage key of _allowances[owner][spender] at slot
function nestedMappingKey(owner, spender, slot) {
    const inner = mappingKey(owner, slot);
    return keccak256Hex(encAddr(spender) + inner.slice(2));
}

// Read-based balance-slot scan: the pair's token balance is known from
// reserves, so the slot whose storage equals that balance is _balances.
// Priority order puts the common layouts first (standard OZ 0/1,
// Initializable-shifted 1/2, proxy-offset ~100) before a full sweep.
function balanceSlotOrder() {
    const priority = [0, 1, 2, 3, 4, 5, 6, 7, 8, 50, 51, 52, 100, 101, 102, 103, 104, 105];
    const rest = [];
    for (let s = 0; s <= 128; s++) {
        if (!priority.includes(s)) rest.push(s);
    }
    return [...priority, ...rest];
}

export async function discoverBalanceSlot(rpc, tokenAddress, pairAddress, pairBalance) {
    if (pairBalance <= 0n) return null;
    for (const slot of balanceSlotOrder()) {
        try {
            const key = mappingKey(pairAddress, slot);
            const value = await rpc.call('eth_getStorageAt', [tokenAddress, key, 'latest']);
            if (value && BigInt(value) === pairBalance) return slot;
        } catch {
            // eth_getStorageAt unsupported / node error — keep scanning
            continue;
        }
    }
    return null;
}

// Override-probe for reflection-style tokens (stored _rOwned !=
// balanceOf): override the pair's key at each slot to 0; if
// balanceOf(pair) becomes 0, that slot affects the balance.
export async function probeReflectionSlot(rpc, tokenAddress, pairAddress) {
    for (let slot = 0; slot <= REFLECTION_PROBE_SLOTS; slot++) {
        try {
            const key = mappingKey(pairAddress, slot);
            const override = { [tokenAddress]: { stateDiff: { [key]: '0x' + encUint(0) } } };
            const bal = await rpc.call('eth_call', [
                { to: tokenAddress, data: SEL_BALANCE_OF + encAddr(pairAddress) },
                'latest',
                override
            ]);
            if (bal && BigInt(bal) === 0n) return slot;
        } catch {
            continue;
        }
    }
    return null;
}

// ---------------------------------------------------------------------------
// Pair reserves (to know the pair's token balance for slot discovery)
// ---------------------------------------------------------------------------

async function pairTokenBalance(rpc, tokenAddress, pairAddress) {
    const reservesHex = await rpc.call('eth_call', [
        { to: pairAddress, data: SEL_GET_RESERVES }, 'latest'
    ]);
    const reserve0 = parseUint(reservesHex, 0);
    const reserve1 = parseUint(reservesHex, 1);
    const token0 = await rpc.call('eth_call', [
        { to: pairAddress, data: SEL_TOKEN0 }, 'latest'
    ]);
    const token0Addr = '0x' + token0.slice(-40).toLowerCase();
    return token0Addr === tokenAddress.toLowerCase() ? reserve0 : reserve1;
}

// ---------------------------------------------------------------------------
// Holder search (no state overrides)
// ---------------------------------------------------------------------------

async function latestBlock(rpc) {
    const hex = await rpc.call('eth_blockNumber', []);
    return BigInt(hex);
}

function logsToAddresses(logs) {
    const seen = new Set();
    const out = [];
    for (let i = logs.length - 1; i >= 0; i--) {
        const topics = logs[i].topics || [];
        const addr = topics[2] ? '0x' + topics[2].slice(-40) : null;
        if (addr && !seen.has(addr.toLowerCase())) {
            seen.add(addr.toLowerCase());
            out.push(addr);
        }
    }
    return out;
}

async function getLogsSafe(rpc, filter) {
    try {
        const logs = await rpc.call('eth_getLogs', [filter]);
        return Array.isArray(logs) ? logs : [];
    } catch {
        return [];
    }
}

// Returns candidate seller addresses in priority order:
// token contract itself, recent buyers, recent router approvers.
export async function findSellerCandidates(rpc, tokenAddress, pairAddress) {
    const candidates = [];
    const seen = new Set();
    const add = (a) => {
        if (a && !seen.has(a.toLowerCase())) {
            seen.add(a.toLowerCase());
            candidates.push(a);
        }
    };

    // 1. The token contract itself often holds its own supply
    // (proven live: AGC holds 4.7e25 with max router allowance).
    add(tokenAddress);

    // 2. Recent buyers: Transfer logs with from == pair
    try {
        const latest = await latestBlock(rpc);
        const fromBlock = '0x' + (latest - BigInt(TRANSFER_LOG_BLOCKS)).toString(16);
        const logs = await getLogsSafe(rpc, {
            address: tokenAddress,
            fromBlock,
            toBlock: 'latest',
            topics: [TRANSFER_TOPIC, '0x' + encAddr(pairAddress), null]
        });
        for (const buyer of logsToAddresses(logs).slice(0, MAX_HOLDER_CANDIDATES)) add(buyer);
    } catch {
        // Log search failed — continue with what we have
    }

    // 3. Recent approvers of the router (Approval logs, spender == router)
    try {
        const latest = await latestBlock(rpc);
        let to = latest;
        for (let chunk = 0; chunk < APPROVAL_LOG_BLOCKS / APPROVAL_LOG_CHUNK; chunk++) {
            const from = to - BigInt(APPROVAL_LOG_CHUNK);
            const logs = await getLogsSafe(rpc, {
                address: tokenAddress,
                fromBlock: '0x' + from.toString(16),
                toBlock: '0x' + to.toString(16),
                topics: [APPROVAL_TOPIC, null, '0x' + encAddr(PANCAKE_ROUTER)]
            });
            // Approval topics: [event, owner, spender] — owners are topics[1]
            const owners = [];
            const ownerSeen = new Set();
            for (let i = logs.length - 1; i >= 0; i--) {
                const topics = logs[i].topics || [];
                const owner = topics[1] ? '0x' + topics[1].slice(-40) : null;
                if (owner && !ownerSeen.has(owner.toLowerCase())) {
                    ownerSeen.add(owner.toLowerCase());
                    owners.push(owner);
                }
            }
            for (const owner of owners.slice(0, MAX_HOLDER_CANDIDATES)) add(owner);
            to = from;
        }
    } catch {
        // Log search failed — continue with what we have
    }

    return candidates;
}

// Pick sellers that can actually sell sellAmount (balance + allowance).
// Returns up to MAX_SELLERS_TO_TRY entries {seller, sellAmount, source}.
async function findSellers(rpc, tokenAddress, pairAddress, amountOut) {
    const candidates = await findSellerCandidates(rpc, tokenAddress, pairAddress);
    const sellers = [];
    for (let i = 0; i < candidates.length && sellers.length < MAX_SELLERS_TO_TRY; i++) {
        const candidate = candidates[i];
        try {
            const bal = await balanceOf(rpc, tokenAddress, candidate);
            if (bal <= 0n) continue;
            const sellAmount = bal < BigInt(amountOut) ? bal : BigInt(amountOut);
            const allw = await allowance(rpc, tokenAddress, candidate, PANCAKE_ROUTER);
            if (allw < sellAmount) continue;
            sellers.push({
                seller: candidate,
                sellAmount: sellAmount.toString(),
                source: candidate.toLowerCase() === tokenAddress.toLowerCase() ? 'token-contract' : 'holder'
            });
        } catch {
            continue;
        }
    }
    return sellers;
}

// ---------------------------------------------------------------------------
// The real sell path: transferFrom + full router swap from a seller
// ---------------------------------------------------------------------------

function encodeSwapCalldata(tokenAddress, quote, amountIn, seller) {
    const isWbnbQuote = quote.address.toLowerCase() === WBNB.toLowerCase();
    const selector = isWbnbQuote ? SEL_SWAP_TOKENS_FOR_ETH : SEL_SWAP_TOKENS_FOR_TOKENS;
    const path = [tokenAddress, quote.address];
    // (amountIn, amountOutMin=0, path offset, to, deadline, path len, path...)
    return selector +
        encUint(amountIn) +
        encUint(0) +
        encUint(160) + // offset to path array (5 * 32 bytes after selector)
        encAddr(seller) +
        encUint(4294967295) + // deadline (far future)
        encUint(path.length) +
        path.map(encAddr).join('');
}

async function tryTransferFrom(rpc, tokenAddress, pairAddress, seller, amount, override) {
    const data = SEL_TRANSFER_FROM + encAddr(seller) + encAddr(pairAddress) + encUint(amount);
    const tx = { to: tokenAddress, from: PANCAKE_ROUTER, data };
    const params = override ? [tx, 'latest', override] : [tx, 'latest'];
    try {
        await rpc.call('eth_call', params);
        return { success: true };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

async function tryRouterSwap(rpc, tokenAddress, quote, seller, amount, override) {
    const data = encodeSwapCalldata(tokenAddress, quote, amount, seller);
    const tx = { to: PANCAKE_ROUTER, from: seller, data };
    const params = override ? [tx, 'latest', override] : [tx, 'latest'];
    try {
        await rpc.call('eth_call', params);
        return { success: true };
    } catch (error) {
        return { success: false, error: error.message };
    }
}

// Sell from a validated seller (balance + allowance already known, or
// supplied via override). transferFrom first (validates the seller /
// the allowance slot), then the full router swap.
// Returns {success, conclusive, error} — a revert here is PROVEN only
// when it is not an allowance/balance/ambiguous error.
async function sellFromSeller(rpc, tokenAddress, pairAddress, quote, seller, amount, override) {
    const tf = await tryTransferFrom(rpc, tokenAddress, pairAddress, seller, amount, override);
    if (!tf.success) {
        if (isAllowanceOrBalanceError(tf.error) || isAmbiguousRevert(tf.error)) {
            return { success: false, conclusive: false, error: tf.error, stage: 'transferFrom' };
        }
        return { success: false, conclusive: true, error: tf.error, stage: 'transferFrom' };
    }
    const swap = await tryRouterSwap(rpc, tokenAddress, quote, seller, amount, override);
    if (!swap.success) {
        if (isAllowanceOrBalanceError(swap.error) || isAmbiguousRevert(swap.error)) {
            return { success: false, conclusive: false, error: swap.error, stage: 'swap' };
        }
        return { success: false, conclusive: true, error: swap.error, stage: 'swap' };
    }
    return { success: true, conclusive: true };
}

/**
 * Simulate sell: transfer tokens from a real seller and run the full
 * router swap, exactly as a real sell would.
 * @param {Object} rpc - RPC client with call method
 * @param {string} tokenAddress - Token contract address
 * @param {string} pairAddress - Pair address
 * @param {string} amountOut - Amount of tokens to sell (from buy simulation)
 * @param {Object} quote - Quote token config {symbol, address, decimals, simAmount}
 * @returns {Promise<Object>} {success, conclusive, method, seller, sellAmount, error}
 *          method: 'holder' | 'override' | 'none'
 *          conclusive=false means "no meaningful simulation could run"
 *          — the caller must NOT flag this as a honeypot.
 */
export async function simulateSell(rpc, tokenAddress, pairAddress, amountOut, quote = QUOTE_TOKENS[0]) {
    // --- Path 1: real holder with balance + router allowance ---
    const sellers = await findSellers(rpc, tokenAddress, pairAddress, amountOut);
    for (const { seller, sellAmount } of sellers) {
        const result = await sellFromSeller(rpc, tokenAddress, pairAddress, quote, seller, sellAmount, null);
        if (result.success) {
            return { success: true, conclusive: true, method: 'holder', seller, sellAmount };
        }
        if (result.conclusive) {
            // Proven sell block from a valid seller
            return { success: false, conclusive: true, method: 'holder', seller, sellAmount, error: result.error };
        }
        // Inconclusive for this seller (stale balance/allowance) — try the next
    }

    // --- Path 2: state-override with dead as seller ---
    // Dead holds almost every token; only its router allowance needs
    // overriding (at the discovered _allowances slot).
    try {
        const deadBalance = await balanceOf(rpc, tokenAddress, DEAD);
        const pairBalance = await pairTokenBalance(rpc, tokenAddress, pairAddress);

        let balanceSlot = await discoverBalanceSlot(rpc, tokenAddress, pairAddress, pairBalance);
        if (balanceSlot === null) {
            balanceSlot = await probeReflectionSlot(rpc, tokenAddress, pairAddress);
        }
        if (balanceSlot === null) {
            return {
                success: false, conclusive: false, method: 'none',
                error: 'No holder with balance+allowance found, and no _balances storage slot discovered — sell simulation inconclusive'
            };
        }

        // Seller: dead if it holds the token, else 0x1 with its balance
        // overridden too (proven live for AGC/CAKE).
        const seller = deadBalance > 0n ? DEAD : SIMULATED_BUYER;
        const sellAmount = seller === DEAD
            ? (deadBalance < BigInt(amountOut) ? deadBalance.toString() : amountOut)
            : amountOut;

        for (let attempt = 0; attempt < ALLOWANCE_SLOT_TRIES; attempt++) {
            const allowanceSlot = balanceSlot + 1 + attempt;
            const stateDiff = {};
            if (seller === SIMULATED_BUYER) {
                stateDiff[mappingKey(seller, balanceSlot)] = '0x' + encUint(sellAmount);
            }
            stateDiff[nestedMappingKey(seller, PANCAKE_ROUTER, allowanceSlot)] = '0x' + encUint(sellAmount);
            const override = { [tokenAddress]: { stateDiff } };

            const result = await sellFromSeller(rpc, tokenAddress, pairAddress, quote, seller, sellAmount, override);
            if (result.success) {
                return { success: true, conclusive: true, method: 'override', seller, sellAmount, balanceSlot, allowanceSlot };
            }
            if (result.conclusive) {
                return { success: false, conclusive: true, method: 'override', seller, sellAmount, balanceSlot, allowanceSlot, error: result.error };
            }
            // Allowance/balance error at this slot assumption — the slot
            // guess was wrong. Only retry when the failure was at
            // transferFrom (allowance validation); a swap-stage failure
            // with an allowance error means the slot was right but the
            // swap itself failed on allowance — also retry once more.
            if (result.stage !== 'transferFrom' && result.stage !== 'swap') break;
            // continue to the next allowance-slot candidate
        }

        return {
            success: false, conclusive: false, method: 'override',
            error: 'Could not validate the _allowances slot (allowance errors at every candidate slot) — sell simulation inconclusive'
        };
    } catch (error) {
        return {
            success: false, conclusive: false, method: 'none',
            error: `Sell simulation errored: ${error.message}`
        };
    }
}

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
    const selector = SEL_GET_AMOUNTS_OUT;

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
 * Run full honeypot simulation: check pair, simulate buy, simulate sell
 * Special case: when token IS WBNB, honeypot check is not applicable
 * @param {Object} rpc - RPC client with call method
 * @param {string} tokenAddress - Token contract address
 * @returns {Promise<Object>} {hasPair, pairAddress, quoteSymbol, quoteAddress,
 *          buySuccess, sellSuccess, conclusive, method, seller, sellAmount,
 *          sellError, error}
 *          conclusive=false means the simulation could not run to a
 *          definite answer — the caller must treat this as 'unknown' (+0),
 *          NEVER as a honeypot.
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
            conclusive: false,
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
            conclusive: false,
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
            conclusive: false,
            error: `Buy simulation failed: ${buyResult.error}`
        };
    }

    // Step 3: Simulate sell (real sell path from a real seller)
    const sellResult = await simulateSell(rpc, tokenAddress, pairAddress, buyResult.amountOut, quote);

    return {
        hasPair: true,
        pairAddress,
        quoteSymbol: quote.symbol,
        quoteAddress: quote.address,
        buySuccess: true,
        buyAmountIn: buyResult.amountIn,
        buyAmountOut: buyResult.amountOut,
        sellSuccess: sellResult.success,
        conclusive: sellResult.conclusive,
        method: sellResult.method,
        seller: sellResult.seller,
        sellAmount: sellResult.sellAmount,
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
