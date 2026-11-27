/**
 * MintSpector — Contract Reader
 * getCode, ERC-20 metadata, owner detection
 */

/**
 * Check if address has contract code
 * @param {Object} rpc - RPC client with call method
 * @param {string} address - Contract address
 * @returns {Promise<number>} Bytecode length (0 = not a contract)
 */
export async function getCode(rpc, address) {
    const code = await rpc.call('eth_getCode', [address, 'latest']);
    // Strip '0x' prefix and count hex chars, divide by 2 for bytes
    return code === '0x' ? 0 : (code.length - 2) / 2;
}

/**
 * Get ERC-20 metadata (name, symbol, decimals, totalSupply)
 * @param {Object} rpc - RPC client with call method
 * @param {string} address - Token contract address
 * @returns {Promise<Object>} {name, symbol, decimals, totalSupply}
 */
export async function getMetadata(rpc, address) {
    // ERC-20 function selectors
    const selectors = {
        name: '0x06fdde03',       // name()
        symbol: '0x95d89b41',     // symbol()
        decimals: '0x313ce567',   // decimals()
        totalSupply: '0x18160ddd' // totalSupply()
    };

    const [nameHex, symbolHex, decimalsHex, totalSupplyHex] = await Promise.all([
        rpc.call('eth_call', [{ to: address, data: selectors.name }, 'latest']),
        rpc.call('eth_call', [{ to: address, data: selectors.symbol }, 'latest']),
        rpc.call('eth_call', [{ to: address, data: selectors.decimals }, 'latest']),
        rpc.call('eth_call', [{ to: address, data: selectors.totalSupply }, 'latest'])
    ]);

    return {
        name: decodeString(nameHex),
        symbol: decodeString(symbolHex),
        decimals: parseInt(decimalsHex, 16),
        totalSupply: BigInt(totalSupplyHex).toString()
    };
}

/**
 * Get contract owner address
 * @param {Object} rpc - RPC client with call method
 * @param {string} address - Contract address
 * @returns {Promise<string|null>} Owner address or null if no owner() function
 */
export async function getOwner(rpc, address) {
    const selector = '0x8da5cb5b'; // owner()
    
    try {
        const result = await rpc.call('eth_call', [
            { to: address, data: selector },
            'latest'
        ]);
        
        // Parse address from result (last 40 hex chars, padded to 64)
        if (!result || result === '0x' || result.length < 66) {
            return null;
        }
        
        const ownerAddress = '0x' + result.slice(-40);
        return ownerAddress;
    } catch (error) {
        // Call reverted = no owner() function
        return null;
    }
}

/**
 * Decode ABI-encoded string from eth_call result
 * @param {string} hex - Hex string from eth_call
 * @returns {string} Decoded string
 */
function decodeString(hex) {
    if (!hex || hex === '0x') {
        return '';
    }
    
    try {
        // ABI string encoding:
        // 0x + 64 chars (offset) + 64 chars (length) + data
        const data = hex.slice(2);
        
        // Get length (second 32 bytes)
        const length = parseInt(data.slice(64, 128), 16);
        
        // Get string data (after length)
        const stringData = data.slice(128, 128 + length * 2);
        
        // Convert hex to string
        let result = '';
        for (let i = 0; i < stringData.length; i += 2) {
            const byte = parseInt(stringData.slice(i, i + 2), 16);
            if (byte > 0) {
                result += String.fromCharCode(byte);
            }
        }
        
        return result;
    } catch (error) {
        return '';
    }
}
