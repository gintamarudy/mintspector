/**
 * MintSpector — Scoring Engine Tests
 * Unit tests for weights/thresholds + property tests for bounds/monotonicity/determinism
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { calculateScore } from '../js/scoring.js';

// ============================================================================
// Unit Tests — Weights and Thresholds
// ============================================================================

test('Empty evidence returns score 0, verdict SAFE', () => {
    const result = calculateScore([]);
    assert.equal(result.score, 0);
    assert.equal(result.verdict, 'SAFE');
});

test('Single DANGER evidence with +30 points', () => {
    const evidence = [
        { check: 'contract', level: 'danger', detail: 'High sell tax 50%' }
    ];
    const result = calculateScore(evidence);
    assert.equal(result.score, 30);
    assert.equal(result.verdict, 'CAUTION');
    assert.equal(result.evidence[0].points, 30);
});

test('Honeypot sell-fail adds +40 points (DANGER)', () => {
    const evidence = [
        { check: 'honeypot', level: 'danger', detail: 'Simulated sell reverted' }
    ];
    const result = calculateScore(evidence);
    assert.equal(result.score, 40);
    assert.equal(result.verdict, 'CAUTION');
    assert.equal(result.evidence[0].points, 40);
});

test('No liquidity adds +25 points (DANGER)', () => {
    const evidence = [
        { check: 'liquidity', level: 'danger', detail: 'No liquidity pair found' }
    ];
    const result = calculateScore(evidence);
    assert.equal(result.score, 25);
    assert.equal(result.verdict, 'SAFE');
    assert.equal(result.evidence[0].points, 25);
});

test('CAUTION evidence adds +12 points', () => {
    const evidence = [
        { check: 'owner', level: 'caution', detail: 'Owner live: 0x...' }
    ];
    const result = calculateScore(evidence);
    assert.equal(result.score, 12);
    assert.equal(result.verdict, 'SAFE');
    assert.equal(result.evidence[0].points, 12);
});

test('SAFE evidence adds +0 points', () => {
    const evidence = [
        { check: 'contract', level: 'safe', detail: 'Ownership renounced' }
    ];
    const result = calculateScore(evidence);
    assert.equal(result.score, 0);
    assert.equal(result.verdict, 'SAFE');
    assert.equal(result.evidence[0].points, 0);
});

test('UNKNOWN evidence adds +0 points but is listed', () => {
    const evidence = [
        { check: 'whois', level: 'unknown', detail: 'RDAP unavailable' }
    ];
    const result = calculateScore(evidence);
    assert.equal(result.score, 0);
    assert.equal(result.verdict, 'SAFE');
    assert.equal(result.evidence[0].points, 0);
});

test('Multiple evidence items accumulate points', () => {
    const evidence = [
        { check: 'honeypot', level: 'danger', detail: 'Sell fails' },
        { check: 'owner', level: 'caution', detail: 'Owner live' },
        { check: 'contract', level: 'safe', detail: 'Valid ERC-20' }
    ];
    const result = calculateScore(evidence);
    // 40 (honeypot) + 12 (caution) + 0 (safe) = 52
    assert.equal(result.score, 52);
    assert.equal(result.verdict, 'CAUTION');
});

test('Score capped at 100', () => {
    const evidence = [
        { check: 'honeypot', level: 'danger', detail: 'Sell fails' },
        { check: 'tax', level: 'danger', detail: '99% tax' },
        { check: 'liquidity', level: 'danger', detail: 'Low liquidity' },
        { check: 'owner', level: 'caution', detail: 'Owner live' },
        { check: 'holders', level: 'caution', detail: 'High concentration' }
    ];
    const result = calculateScore(evidence);
    // 40 + 30 + 25 + 12 + 12 = 119, capped at 100
    assert.equal(result.score, 100);
    assert.equal(result.verdict, 'DANGER');
});

test('Score floored at 0', () => {
    const evidence = [
        { check: 'contract', level: 'safe', detail: 'All checks pass' }
    ];
    const result = calculateScore(evidence);
    assert.equal(result.score, 0);
    assert.equal(result.verdict, 'SAFE');
});

// ============================================================================
// Verdict Thresholds
// ============================================================================

test('Score 0-29 → SAFE verdict', () => {
    const evidence = [
        { check: 'liquidity', level: 'danger', detail: 'Low liquidity' } // +25
    ];
    const result = calculateScore(evidence);
    assert.equal(result.score, 25);
    assert.equal(result.verdict, 'SAFE');
});

test('Score 30-59 → CAUTION verdict', () => {
    const evidence = [
        { check: 'honeypot', level: 'danger', detail: 'Sell fails' } // +40
    ];
    const result = calculateScore(evidence);
    assert.equal(result.score, 40);
    assert.equal(result.verdict, 'CAUTION');
});

test('Score 60-100 → DANGER verdict', () => {
    const evidence = [
        { check: 'honeypot', level: 'danger', detail: 'Sell fails' },
        { check: 'tax', level: 'danger', detail: '99% tax' }
    ];
    const result = calculateScore(evidence);
    // 40 + 30 = 70
    assert.equal(result.score, 70);
    assert.equal(result.verdict, 'DANGER');
});

test('Exact threshold 30 → CAUTION', () => {
    const evidence = [
        { check: 'tax', level: 'danger', detail: 'High tax' } // +30
    ];
    const result = calculateScore(evidence);
    assert.equal(result.score, 30);
    assert.equal(result.verdict, 'CAUTION');
});

test('Exact threshold 60 → DANGER', () => {
    const evidence = [
        { check: 'honeypot', level: 'danger', detail: 'Sell fails' },
        { check: 'liquidity', level: 'danger', detail: 'Low liquidity' }
    ];
    const result = calculateScore(evidence);
    // 40 + 25 = 65 (adjust to get exactly 60)
    // Let me use different combo: 30 + 30 = 60
    const evidence2 = [
        { check: 'tax', level: 'danger', detail: 'High tax' },
        { check: 'liquidity', level: 'danger', detail: 'Low liquidity' },
        { check: 'owner', level: 'caution', detail: 'Owner live' },
        { check: 'holders', level: 'caution', detail: 'High concentration' },
        { check: 'domain', level: 'caution', detail: 'Young domain' }
    ];
    const result2 = calculateScore(evidence2);
    // 30 + 25 + 12 + 12 + 12 = 91, need to find exact 60
    // Let's use: 40 + 12 + 12 = 64, or 25 + 30 + 12 = 67
    // For exact 60: need multiple caution (5 × 12 = 60)
    const evidence3 = Array(5).fill({ check: 'test', level: 'caution', detail: 'Test' });
    const result3 = calculateScore(evidence3);
    assert.equal(result3.score, 60);
    assert.equal(result3.verdict, 'DANGER');
});

// ============================================================================
// Property Tests — Bounds
// ============================================================================

test('Property: Score always between 0-100 (random evidence)', () => {
    for (let i = 0; i < 100; i++) {
        const evidence = generateRandomEvidence();
        const result = calculateScore(evidence);
        assert.ok(result.score >= 0, `Score ${result.score} is below 0`);
        assert.ok(result.score <= 100, `Score ${result.score} is above 100`);
    }
});

// ============================================================================
// Property Tests — Monotonicity
// ============================================================================

test('Property: Adding danger item never lowers score', () => {
    for (let i = 0; i < 50; i++) {
        const evidence = generateRandomEvidence();
        const score1 = calculateScore(evidence).score;
        
        // Add a danger item
        evidence.push({ check: 'test', level: 'danger', detail: 'Test danger' });
        const score2 = calculateScore(evidence).score;
        
        assert.ok(score2 >= score1, 
            `Adding danger lowered score: ${score1} → ${score2}`);
    }
});

test('Property: Adding caution item never lowers score', () => {
    for (let i = 0; i < 50; i++) {
        const evidence = generateRandomEvidence();
        const score1 = calculateScore(evidence).score;
        
        evidence.push({ check: 'test', level: 'caution', detail: 'Test caution' });
        const score2 = calculateScore(evidence).score;
        
        assert.ok(score2 >= score1,
            `Adding caution lowered score: ${score1} → ${score2}`);
    }
});

test('Property: Adding safe item never changes score', () => {
    for (let i = 0; i < 50; i++) {
        const evidence = generateRandomEvidence();
        const score1 = calculateScore(evidence).score;
        
        evidence.push({ check: 'test', level: 'safe', detail: 'Test safe' });
        const score2 = calculateScore(evidence).score;
        
        assert.equal(score2, score1,
            `Adding safe changed score: ${score1} → ${score2}`);
    }
});

test('Property: Adding unknown item never changes score', () => {
    for (let i = 0; i < 50; i++) {
        const evidence = generateRandomEvidence();
        const score1 = calculateScore(evidence).score;
        
        evidence.push({ check: 'test', level: 'unknown', detail: 'Test unknown' });
        const score2 = calculateScore(evidence).score;
        
        assert.equal(score2, score1,
            `Adding unknown changed score: ${score1} → ${score2}`);
    }
});

// ============================================================================
// Property Tests — Determinism
// ============================================================================

test('Property: Same inputs always produce same score', () => {
    for (let i = 0; i < 50; i++) {
        const evidence = generateRandomEvidence();
        
        // Deep clone to ensure independence
        const evidence1 = JSON.parse(JSON.stringify(evidence));
        const evidence2 = JSON.parse(JSON.stringify(evidence));
        
        const result1 = calculateScore(evidence1);
        const result2 = calculateScore(evidence2);
        
        assert.equal(result1.score, result2.score,
            'Same inputs produced different scores');
        assert.equal(result1.verdict, result2.verdict,
            'Same inputs produced different verdicts');
    }
});

test('Property: Order of evidence does not affect score', () => {
    for (let i = 0; i < 50; i++) {
        const evidence = generateRandomEvidence();
        const evidenceReversed = [...evidence].reverse();
        
        const result1 = calculateScore(evidence);
        const result2 = calculateScore(evidenceReversed);
        
        assert.equal(result1.score, result2.score,
            'Evidence order affected score');
        assert.equal(result1.verdict, result2.verdict,
            'Evidence order affected verdict');
    }
});

// ============================================================================
// Evidence Output Validation
// ============================================================================

test('Output evidence includes points for each item', () => {
    const evidence = [
        { check: 'honeypot', level: 'danger', detail: 'Sell fails' },
        { check: 'owner', level: 'caution', detail: 'Owner live' },
        { check: 'contract', level: 'safe', detail: 'Valid' }
    ];
    const result = calculateScore(evidence);
    
    assert.equal(result.evidence.length, 3);
    assert.equal(result.evidence[0].points, 40);
    assert.equal(result.evidence[1].points, 12);
    assert.equal(result.evidence[2].points, 0);
});

test('Output preserves all evidence fields', () => {
    const evidence = [
        { check: 'honeypot', level: 'danger', detail: 'Sell fails', extra: 'data' }
    ];
    const result = calculateScore(evidence);
    
    assert.equal(result.evidence[0].check, 'honeypot');
    assert.equal(result.evidence[0].level, 'danger');
    assert.equal(result.evidence[0].detail, 'Sell fails');
    assert.ok(result.evidence[0].hasOwnProperty('points'));
});

// ============================================================================
// Helper: Generate Random Evidence
// ============================================================================

function generateRandomEvidence() {
    const levels = ['safe', 'caution', 'danger', 'unknown'];
    const checks = ['contract', 'honeypot', 'tax', 'liquidity', 'owner', 'holders', 'whois'];
    
    const count = Math.floor(Math.random() * 10); // 0-9 items
    const evidence = [];
    
    for (let i = 0; i < count; i++) {
        evidence.push({
            check: checks[Math.floor(Math.random() * checks.length)],
            level: levels[Math.floor(Math.random() * levels.length)],
            detail: `Random detail ${i}`
        });
    }
    
    return evidence;
}
