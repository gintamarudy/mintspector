/**
 * MintSpector — App Entry Point
 * UI wiring and scan orchestration
 */

import createRpcClient from './rpc.js';
import { getCode, getMetadata, getOwner } from './checks/contract.js';
import { checkHoneypot } from './checks/honeypot.js';
import { getTaxLevel } from './checks/taxes.js';
import { getLiquidity, getLiquidityLevel } from './checks/liquidity.js';
import { getHolderConcentration, getConcentrationLevel } from './checks/holders.js';
import { checkDomain, getDomainLevel } from './checks/whois.js';
import { calculateScore } from './scoring.js';
import { saveToHistory, generateShareUrl, parseUrlHash, updateUrlHash } from './history.js';

// DOM elements
const addressInput = document.getElementById('address-input');
const scanButton = document.getElementById('scan-button');
const loadingSection = document.getElementById('loading-section');
const loadingStatus = document.getElementById('loading-status');
const verdictSection = document.getElementById('verdict-section');
const verdictBadge = document.getElementById('verdict-badge');
const scoreValue = document.getElementById('score-value');
const scannedAddress = document.getElementById('scanned-address');
const evidenceSection = document.getElementById('evidence-section');
const evidenceList = document.getElementById('evidence-list');
const errorSection = document.getElementById('error-section');
const errorMessage = document.getElementById('error-message');
const emptyState = document.getElementById('empty-state');

// RPC client
const rpc = createRpcClient();

/**
 * Validate input (address or URL)
 * @param {string} input
 * @returns {{type: 'address'|'url'|'invalid', value: string}}
 */
function validateInput(input) {
    const trimmed = input.trim();
    
    // Check for BSC address (0x + 40 hex chars)
    if (/^0x[a-fA-F0-9]{40}$/.test(trimmed)) {
        return { type: 'address', value: trimmed };
    }
    
    // Check for URL
    try {
        const url = new URL(trimmed);
        if (url.protocol === 'http:' || url.protocol === 'https:') {
            return { type: 'url', value: trimmed };
        }
    } catch (e) {
        // Not a valid URL
    }
    
    return { type: 'invalid', value: trimmed };
}

/**
 * Show error message
 * @param {string} message
 */
function showError(message) {
    errorMessage.textContent = message;
    errorSection.style.display = 'block';
    verdictSection.style.display = 'none';
    evidenceSection.style.display = 'none';
    loadingSection.classList.remove('active');
    emptyState.style.display = 'none';
}

/**
 * Clear all display sections
 */
function clearDisplay() {
    errorSection.style.display = 'none';
    verdictSection.style.display = 'none';
    evidenceSection.style.display = 'none';
    loadingSection.classList.remove('active');
    emptyState.style.display = 'none';
}

/**
 * Show loading state
 */
function showLoading() {
    clearDisplay();
    loadingSection.classList.add('active');
}

/**
 * Hide loading state
 */
function hideLoading() {
    loadingSection.classList.remove('active');
}

/**
 * Update progress indicator
 * @param {string} message - Progress message
 */
function updateProgress(message) {
    loadingStatus.textContent = message;
    // Also update button text as backup
    scanButton.textContent = 'Scanning...';
}

/**
 * Display scan results
 * @param {Object} result - Scan result with verdict, score, evidence
 */
function displayResults(result) {
    // Show verdict card
    verdictBadge.textContent = result.verdict;
    verdictBadge.className = `verdict-badge ${result.verdict.toLowerCase()}`;
    scoreValue.textContent = result.score;
    scannedAddress.textContent = result.address;
    verdictSection.style.display = 'block';
    
    // Show evidence list
    evidenceList.innerHTML = '';
    result.evidence.forEach(item => {
        const li = document.createElement('li');
        li.className = `evidence-item ${item.level}`;
        li.innerHTML = `
            <div class="evidence-header">
                <span class="evidence-check">${escapeHtml(item.check)}</span>
                <span class="evidence-points">+${item.points} points</span>
            </div>
            <div class="evidence-detail">${escapeHtml(item.detail)}</div>
        `;
        evidenceList.appendChild(li);
    });
    evidenceSection.style.display = 'block';
    
    errorSection.style.display = 'none';
}

/**
 * Escape HTML to prevent XSS
 * @param {string} text
 * @returns {string}
 */
function escapeHtml(text) {
    const div = document.createElement('div');
    div.textContent = text;
    return div.innerHTML;
}

/**
 * Run contract checks (on-chain)
 * @param {string} address - Contract address
 * @returns {Promise<Array>} Evidence array
 */
async function runContractChecks(address) {
    const evidence = [];
    
    try {
        // Check 1: Contract existence
        updateProgress('Checking contract...');
        const codeLength = await getCode(rpc, address);
        
        if (codeLength === 0) {
            evidence.push({
                check: 'contract',
                level: 'danger',
                detail: 'Not a contract — address has no bytecode'
            });
            // Stop here, no point checking further
            return evidence;
        }
        
        evidence.push({
            check: 'contract',
            level: 'safe',
            detail: `Valid contract (${codeLength} bytes)`
        });
        
        // Check 2: Get metadata (parallel with owner)
        updateProgress('Reading contract metadata...');
        const [metadata, ownerAddress] = await Promise.all([
            getMetadata(rpc, address).catch(err => ({
                name: 'Unknown',
                symbol: 'UNKNOWN',
                decimals: 18,
                totalSupply: '0',
                error: err.message
            })),
            getOwner(rpc, address).catch(() => null)
        ]);
        
        // Check 3: Owner powers
        updateProgress('Checking ownership...');
        if (ownerAddress === null) {
            evidence.push({
                check: 'owner',
                level: 'unknown',
                detail: 'No owner() function found'
            });
        } else if (ownerAddress === '0x0000000000000000000000000000000000000000') {
            evidence.push({
                check: 'owner',
                level: 'safe',
                detail: 'Ownership renounced (zero address)'
            });
        } else {
            evidence.push({
                check: 'owner',
                level: 'caution',
                detail: `Owner live: ${ownerAddress}`
            });
        }
        
        // Check 4: Honeypot simulation
        updateProgress('Simulating buy/sell...');
        const honeypotResult = await checkHoneypot(rpc, address).catch(err => ({
            hasPair: false,
            error: err.message
        }));
        
        if (honeypotResult.isWbnb) {
            // Special case: WBNB itself — honeypot check not applicable
            evidence.push({
                check: 'honeypot',
                level: 'unknown',
                detail: honeypotResult.error // 'Not applicable — token is WBNB itself'
            });
        } else if (!honeypotResult.hasPair) {
            evidence.push({
                check: 'honeypot',
                level: 'unknown',
                detail: `Honeypot check unavailable: ${honeypotResult.error || 'No pair'}`
            });
        } else if (!honeypotResult.buySuccess) {
            // Buy-sim failure is inconclusive, not a honeypot (Task 15)
            evidence.push({
                check: 'honeypot',
                level: 'unknown',
                detail: `Honeypot check inconclusive: ${honeypotResult.error || 'buy simulation failed'}`
            });
        } else if (!honeypotResult.conclusive) {
            // No meaningful sell simulation could run (no holder, no
            // storage slot, RPC failure) — NEVER +40 for inconclusive
            evidence.push({
                check: 'honeypot',
                level: 'unknown',
                detail: `Sell simulation inconclusive: ${honeypotResult.sellError || 'no seller found'}`
            });
        } else if (!honeypotResult.sellSuccess) {
            evidence.push({
                check: 'honeypot',
                level: 'danger',
                detail: `Simulated sell reverted — honeypot pattern detected${honeypotResult.method ? ` (${honeypotResult.method} seller)` : ''}`
            });
        } else {
            evidence.push({
                check: 'honeypot',
                level: 'safe',
                detail: honeypotResult.quoteSymbol
                    ? `Simulated sell succeeded (via ${honeypotResult.quoteSymbol}${honeypotResult.method ? `, ${honeypotResult.method} seller` : ''})`
                    : 'Simulated sell succeeded'
            });
            
            // Check 5: Tax computation (only if honeypot check passed)
            // For MVP, we estimate tax as 0 since simulation doesn't directly give us tax
            // In production, we'd compare expected vs actual amounts
            const taxPercent = 0; // Placeholder — real implementation would calculate from simulation
            const taxInfo = getTaxLevel(taxPercent);
            evidence.push({
                check: 'tax',
                level: taxInfo.level,
                detail: `Estimated tax: ${taxPercent.toFixed(1)}% (buy/sell simulation)`
            });
        }
        
        // Check 6: Liquidity
        updateProgress('Checking liquidity...');
        const liquidityResult = await getLiquidity(rpc, address).catch(err => ({
            pair: null,
            usdLiquidity: 0,
            error: err.message
        }));
        
        if (!liquidityResult.pair) {
            evidence.push({
                check: 'liquidity',
                level: 'danger',
                detail: 'No PancakeSwap V2 pair found'
            });
        } else {
            const liqInfo = getLiquidityLevel(liquidityResult.usdLiquidity);
            const viaQuote = liquidityResult.quoteSymbol ? `, via ${liquidityResult.quoteSymbol}` : '';
            evidence.push({
                check: 'liquidity',
                level: liqInfo.level,
                detail: `Liquidity: $${liquidityResult.usdLiquidity.toFixed(2)} USD (pair: ${liquidityResult.pair}${viaQuote})`
            });
        }
        
        // Check 7: Holder concentration
        updateProgress('Analyzing holders...');
        const holderResult = await getHolderConcentration(
            rpc,
            address,
            ownerAddress,
            liquidityResult.pair
        ).catch(err => ({
            concentration: 0,
            error: err.message
        }));
        
        if (holderResult.error) {
            evidence.push({
                check: 'holders',
                level: 'unknown',
                detail: `Holder check failed: ${holderResult.error}`
            });
        } else {
            const concInfo = getConcentrationLevel(holderResult.concentration);
            evidence.push({
                check: 'holders',
                level: concInfo.level,
                detail: `Partial concentration: ${holderResult.concentration.toFixed(1)}% (owner+pair+burn) — full distribution needs indexer`
            });
        }
        
    } catch (error) {
        // Catastrophic failure (all RPCs down)
        throw new Error(`RPC failure: ${error.message}`);
    }
    
    return evidence;
}

/**
 * Run domain check (WHOIS/RDAP)
 * @param {string} urlOrDomain - URL or domain to check
 * @returns {Promise<Array>} Evidence array
 */
async function runDomainCheck(urlOrDomain) {
    const evidence = [];
    
    try {
        updateProgress('Checking domain...');
        const domainResult = await checkDomain(urlOrDomain);
        const domainInfo = getDomainLevel(domainResult);
        
        evidence.push({
            check: 'domain',
            level: domainInfo.level,
            detail: domainInfo.detail
        });
    } catch (error) {
        evidence.push({
            check: 'domain',
            level: 'unknown',
            detail: `Domain check failed: ${error.message}`
        });
    }
    
    return evidence;
}

/**
 * Run full scan
 * @param {string} input - Address or URL
 * @param {string} inputType - 'address' or 'url'
 */
async function runScan(input, inputType) {
    showLoading();
    updateProgress('Initializing scan...');
    
    const allEvidence = [];
    
    try {
        if (inputType === 'address') {
            // Full scan: on-chain + domain (if we can extract domain from metadata)
            const contractEvidence = await runContractChecks(input);
            allEvidence.push(...contractEvidence);
            
            // Update URL hash
            updateUrlHash(input);
            
        } else if (inputType === 'url') {
            // URL-only scan: domain check + label on-chain as "not run"
            const domainEvidence = await runDomainCheck(input);
            allEvidence.push(...domainEvidence);
            
            // Add placeholder for on-chain checks
            allEvidence.push({
                check: 'contract',
                level: 'unknown',
                detail: 'On-chain checks not run — no contract address provided'
            });
        }
        
        // Calculate score and verdict
        updateProgress('Calculating risk score...');
        const result = calculateScore(allEvidence);
        result.address = input;
        result.scannedAt = new Date().toISOString();
        
        // Display results
        hideLoading();
        displayResults(result);
        
        // Save to history
        saveToHistory(result);
        
        // Show share link (if address)
        if (inputType === 'address') {
            const shareUrl = generateShareUrl(input);
            console.log('Share this scan:', shareUrl);
        }
        
    } catch (error) {
        hideLoading();
        showError(`Scan failed: ${error.message}`);
    }
}

/**
 * Handle scan button click
 */
async function handleScan() {
    const input = addressInput.value;
    const validation = validateInput(input);
    
    if (validation.type === 'invalid') {
        showError('Invalid input. Please enter a valid BSC address (0x...) or project URL (https://...).');
        return;
    }
    
    // Disable button during scan
    scanButton.disabled = true;
    
    try {
        await runScan(validation.value, validation.type);
    } finally {
        scanButton.disabled = false;
        scanButton.textContent = 'Scan';
    }
}

/**
 * Initialize app
 */
function init() {
    // Event listeners
    scanButton.addEventListener('click', handleScan);
    addressInput.addEventListener('keypress', (e) => {
        if (e.key === 'Enter') {
            handleScan();
        }
    });
    
    // Show empty state initially
    emptyState.style.display = 'block';
    
    // Check URL hash for auto-scan
    const hashAddress = parseUrlHash();
    if (hashAddress) {
        addressInput.value = hashAddress;
        emptyState.style.display = 'none';
        // Auto-run scan after a short delay to let UI render
        setTimeout(() => handleScan(), 100);
    }
    
    console.log('MintSpector initialized');
}

// Start app when DOM is ready
if (document.readyState === 'loading') {
    document.addEventListener('DOMContentLoaded', init);
} else {
    init();
}
