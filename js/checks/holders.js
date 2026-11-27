/**
 * MintSpector — Holder Concentration (Partial)
 * Owner/pair/burn balances vs totalSupply
 * Labelled partial — full distribution needs an indexer
 */

const BURN_ADDRESSES = [
    '0x0000000000000000000000000000000000000000', // zero address
    '0x000000000000000000000000000000000000dEaD', // dead address
    '0x0000000000000000000000000000000000000001'  // common burn
];

/**
 * Get balance of an address
 * @param {Object} rpc - RPC client with call method
 * @param {string} tokenAddress - Token contract address
 * @param {string} holderAddress - Address to check balance for
 * @returns {Promise<string>} Balance as string
 */
export async function getBalance(rpc, tokenAddress, holderAddress) {
    const selector = '0x70a08231'; // balanceOf(address)
    const params = selector + holderAddress.slice(2).padStart(64, '0');
    
    try {
        const result = await rpc.call('eth_call', [
            { to: tokenAddress, data: params },
            'latest'
        ]);
        
        return BigInt(result).toString();
    } catch (error) {
        // If balanceOf fails, return 0
        return '0';
    }
}

/**
 * Get total supply of token
 * @param {Object} rpc - RPC client with call method
 * @param {string} tokenAddress - Token contract address
 * @returns {Promise<string>} Total supply as string
 */
export async function getTotalSupply(rpc, tokenAddress) {
    const selector = '0x18160ddd'; // totalSupply()
    
    const result = await rpc.call('eth_call', [
        { to: tokenAddress, data: selector },
        'latest'
    ]);
    
    return BigInt(result).toString();
}

/**
 * Calculate partial holder concentration
 * @param {Object} rpc - RPC client with call method
 * @param {string} tokenAddress - Token contract address
 * @param {string|null} ownerAddress - Owner address (from getOwner)
 * @param {string|null} pairAddress - Pair address (from getPair)
 * @returns {Promise<Object>} {concentration, ownerBalance, pairBalance, burnBalance, totalSupply, partial: true}
 */
export async function getHolderConcentration(rpc, tokenAddress, ownerAddress, pairAddress) {
    // Get total supply
    const totalSupply = await getTotalSupply(rpc, tokenAddress);
    
    if (totalSupply === '0') {
        return {
            concentration: 0,
            ownerBalance: '0',
            pairBalance: '0',
            burnBalance: '0',
            totalSupply: '0',
            partial: true,
            error: 'Total supply is 0'
        };
    }
    
    // Collect addresses to check
    const addressesToCheck = [];
    
    if (ownerAddress && ownerAddress !== '0x0000000000000000000000000000000000000000') {
        addressesToCheck.push({ type: 'owner', address: ownerAddress });
    }
    
    if (pairAddress) {
        addressesToCheck.push({ type: 'pair', address: pairAddress });
    }
    
    // Add burn addresses
    BURN_ADDRESSES.forEach(addr => {
        addressesToCheck.push({ type: 'burn', address: addr });
    });
    
    // Get all balances in parallel
    const balances = await Promise.all(
        addressesToCheck.map(item => getBalance(rpc, tokenAddress, item.address))
    );
    
    // Sum balances by type
    let ownerBalance = 0n;
    let pairBalance = 0n;
    let burnBalance = 0n;
    
    addressesToCheck.forEach((item, index) => {
        const balance = BigInt(balances[index]);
        
        if (item.type === 'owner') {
            ownerBalance += balance;
        } else if (item.type === 'pair') {
            pairBalance += balance;
        } else if (item.type === 'burn') {
            burnBalance += balance;
        }
    });
    
    // Calculate concentration
    const totalSupplyBigInt = BigInt(totalSupply);
    const totalConcentrated = ownerBalance + pairBalance + burnBalance;
    
    // Concentration as percentage (0-100)
    const concentration = totalSupplyBigInt > 0n
        ? Number((totalConcentrated * 10000n) / totalSupplyBigInt) / 100
        : 0;
    
    return {
        concentration,
        ownerBalance: ownerBalance.toString(),
        pairBalance: pairBalance.toString(),
        burnBalance: burnBalance.toString(),
        totalSupply: totalSupply,
        partial: true
    };
}

/**
 * Get concentration level
 * @param {number} concentration - Concentration percentage (0-100)
 * @returns {Object} {level: 'safe'|'caution'|'danger', points}
 */
export function getConcentrationLevel(concentration) {
    if (concentration > 50) {
        return { level: 'caution', points: 12 };
    } else {
        return { level: 'safe', points: 0 };
    }
}
