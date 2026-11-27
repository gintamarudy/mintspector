/**
 * MintSpector — Scoring Engine
 * Pure function: evidence[] → {score, verdict, evidence}
 * 
 * Weights (from design.md):
 * - DANGER (generic): +30 points
 * - DANGER (honeypot sell-fail): +40 points
 * - DANGER (no liquidity): +25 points
 * - CAUTION: +12 points
 * - SAFE: +0 points
 * - UNKNOWN: +0 points (but listed in evidence)
 * 
 * Thresholds:
 * - 0-29: SAFE
 * - 30-59: CAUTION
 * - 60-100: DANGER
 * 
 * Invariants:
 * - Score always 0-100 (capped and floored)
 * - Adding danger/caution never lowers score (monotonicity)
 * - Adding safe/unknown never changes score
 * - Same inputs → same outputs (deterministic)
 */

/**
 * Calculate risk score and verdict from evidence
 * @param {Array} evidence - Array of evidence items: {check, level, detail, ...}
 * @returns {Object} {score, verdict, evidence (with points added)}
 */
export function calculateScore(evidence) {
    if (!evidence || evidence.length === 0) {
        return {
            score: 0,
            verdict: 'SAFE',
            evidence: []
        };
    }
    
    // Calculate points for each evidence item
    const enrichedEvidence = evidence.map(item => {
        const points = calculatePoints(item);
        return {
            ...item,
            points
        };
    });
    
    // Sum all points
    let totalScore = enrichedEvidence.reduce((sum, item) => sum + item.points, 0);
    
    // Cap at 100, floor at 0
    totalScore = Math.max(0, Math.min(100, totalScore));
    
    // Determine verdict based on thresholds
    const verdict = getVerdict(totalScore);
    
    return {
        score: totalScore,
        verdict,
        evidence: enrichedEvidence
    };
}

/**
 * Calculate points for a single evidence item
 * @param {Object} item - Evidence item {check, level, detail}
 * @returns {number} Points to add to score
 */
function calculatePoints(item) {
    const { check, level } = item;
    
    // SAFE and UNKNOWN always contribute 0 points
    if (level === 'safe' || level === 'unknown') {
        return 0;
    }
    
    // CAUTION always contributes +12 points
    if (level === 'caution') {
        return 12;
    }
    
    // DANGER points depend on the check type
    if (level === 'danger') {
        // Honeypot sell-fail: +40 points
        if (check === 'honeypot') {
            return 40;
        }
        
        // No liquidity: +25 points
        if (check === 'liquidity') {
            return 25;
        }
        
        // All other danger checks: +30 points
        return 30;
    }
    
    // Unknown level type: 0 points (defensive)
    return 0;
}

/**
 * Get verdict from score
 * @param {number} score - Risk score (0-100)
 * @returns {string} 'SAFE' | 'CAUTION' | 'DANGER'
 */
function getVerdict(score) {
    if (score >= 60) {
        return 'DANGER';
    }
    
    if (score >= 30) {
        return 'CAUTION';
    }
    
    return 'SAFE';
}
