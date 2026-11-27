/**
 * MintSpector — History Module
 * localStorage history (max 20) + shareable URL hash
 */

const STORAGE_KEY = 'mintspector.history';
const MAX_HISTORY = 20;

/**
 * Save a scan result to history
 * @param {Object} scanResult - {address, score, verdict, evidence, scannedAt}
 */
export function saveToHistory(scanResult) {
    try {
        const history = getHistory();
        
        // Add new scan at the beginning
        history.unshift({
            address: scanResult.address,
            score: scanResult.score,
            verdict: scanResult.verdict,
            scannedAt: scanResult.scannedAt || new Date().toISOString(),
            evidenceCount: scanResult.evidence ? scanResult.evidence.length : 0
        });
        
        // Keep only the most recent MAX_HISTORY items
        if (history.length > MAX_HISTORY) {
            history.splice(MAX_HISTORY);
        }
        
        localStorage.setItem(STORAGE_KEY, JSON.stringify(history));
    } catch (error) {
        console.error('Failed to save to history:', error);
    }
}

/**
 * Get scan history from localStorage
 * @returns {Array} Array of scan results, newest first
 */
export function getHistory() {
    try {
        const data = localStorage.getItem(STORAGE_KEY);
        if (!data) {
            return [];
        }
        
        const history = JSON.parse(data);
        return Array.isArray(history) ? history : [];
    } catch (error) {
        console.error('Failed to load history:', error);
        return [];
    }
}

/**
 * Clear all history
 */
export function clearHistory() {
    try {
        localStorage.removeItem(STORAGE_KEY);
    } catch (error) {
        console.error('Failed to clear history:', error);
    }
}

/**
 * Generate shareable URL for a scan
 * @param {string} address - Contract address to scan
 * @returns {string} Full URL with hash
 */
export function generateShareUrl(address) {
    const baseUrl = window.location.origin + window.location.pathname;
    return `${baseUrl}#scan=${encodeURIComponent(address)}`;
}

/**
 * Parse URL hash to extract scan address
 * @returns {string|null} Address if hash contains scan parameter, null otherwise
 */
export function parseUrlHash() {
    const hash = window.location.hash;
    
    if (!hash || !hash.startsWith('#')) {
        return null;
    }
    
    // Parse hash as query string (without the #)
    const params = new URLSearchParams(hash.slice(1));
    return params.get('scan');
}

/**
 * Update URL hash without reloading page
 * @param {string} address - Contract address
 */
export function updateUrlHash(address) {
    const newHash = `#scan=${encodeURIComponent(address)}`;
    
    // Update URL without triggering navigation
    if (window.history && window.history.replaceState) {
        window.history.replaceState(null, '', newHash);
    } else {
        window.location.hash = newHash;
    }
}
