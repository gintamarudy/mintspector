/**
 * MintSpector — Rotating BSC RPC Client
 * Failover across 3 public BSC endpoints with 8s timeout per attempt
 */

const BSC_ENDPOINTS = [
    'https://bsc.publicnode.com',
    'https://bsc-dataseed.binance.org',
    'https://bsc-dataseed1.bnbchain.org'
];

const TIMEOUT_MS = 8000;

/**
 * Create an RPC client with failover
 * @returns {Object} RPC client with call method
 */
export function createRpcClient() {
    let requestId = 0;

    /**
     * Make a JSON-RPC call with timeout and failover
     * @param {string} method - RPC method name (e.g. 'eth_blockNumber')
     * @param {Array} params - Method parameters
     * @returns {Promise<any>} Parsed result
     * @throws {Error} If all endpoints fail
     */
    async function call(method, params = []) {
        const errors = [];

        for (let i = 0; i < BSC_ENDPOINTS.length; i++) {
            const endpoint = BSC_ENDPOINTS[i];
            
            try {
                const result = await callEndpoint(endpoint, method, params);
                return result;
            } catch (error) {
                errors.push(`Endpoint ${i + 1} (${endpoint}): ${error.message}`);
                // Continue to next endpoint
            }
        }

        // All endpoints failed
        throw new Error(
            `All RPC endpoints failed after ${BSC_ENDPOINTS.length} attempts:\n` +
            errors.join('\n')
        );
    }

    /**
     * Call a single RPC endpoint with timeout
     * @param {string} endpoint - RPC endpoint URL
     * @param {string} method - RPC method name
     * @param {Array} params - Method parameters
     * @returns {Promise<any>} Parsed result
     * @throws {Error} On timeout, network error, or RPC error
     */
    async function callEndpoint(endpoint, method, params) {
        const id = ++requestId;
        
        const body = JSON.stringify({
            jsonrpc: '2.0',
            id,
            method,
            params
        });

        const controller = new AbortController();
        const timeoutId = setTimeout(() => controller.abort(), TIMEOUT_MS);

        try {
            const response = await fetch(endpoint, {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json'
                },
                body,
                signal: controller.signal
            });

            clearTimeout(timeoutId);

            if (!response.ok) {
                throw new Error(`HTTP ${response.status}: ${response.statusText}`);
            }

            const json = await response.json();

            if (json.error) {
                throw new Error(
                    `RPC error ${json.error.code}: ${json.error.message}`
                );
            }

            if (json.id !== id) {
                throw new Error(`Response ID mismatch: expected ${id}, got ${json.id}`);
            }

            return json.result;
        } catch (error) {
            clearTimeout(timeoutId);
            
            if (error.name === 'AbortError') {
                throw new Error(`Timeout after ${TIMEOUT_MS}ms`);
            }
            
            throw error;
        }
    }

    return { call };
}

// Default export for convenience
export default createRpcClient;
