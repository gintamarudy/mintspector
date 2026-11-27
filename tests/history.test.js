/**
 * MintSpector — History Module Tests
 * Tests for localStorage history and URL hash functionality
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';

// Mock localStorage for Node.js environment
global.localStorage = {
    _data: {},
    setItem(key, value) {
        this._data[key] = value;
    },
    getItem(key) {
        return this._data[key] || null;
    },
    removeItem(key) {
        delete this._data[key];
    },
    clear() {
        this._data = {};
    }
};

// Mock window for Node.js environment
global.window = {
    location: {
        origin: 'https://mintspector.app',
        pathname: '/',
        hash: ''
    }
};

// Now import the module after mocks are set up
import { saveToHistory, getHistory, clearHistory, generateShareUrl, parseUrlHash } from '../js/history.js';

test('saveToHistory - saves scan to localStorage', () => {
    clearHistory();
    
    const scan = {
        address: '0x1234567890123456789012345678901234567890',
        score: 42,
        verdict: 'CAUTION',
        evidence: [
            { check: 'test', level: 'caution', detail: 'Test', points: 12 }
        ],
        scannedAt: '2026-11-27T00:00:00Z'
    };
    
    saveToHistory(scan);
    
    const history = getHistory();
    assert.equal(history.length, 1);
    assert.equal(history[0].address, scan.address);
    assert.equal(history[0].score, 42);
    assert.equal(history[0].verdict, 'CAUTION');
});

test('getHistory - returns empty array when no history', () => {
    clearHistory();
    const history = getHistory();
    assert.equal(Array.isArray(history), true);
    assert.equal(history.length, 0);
});

test('saveToHistory - maintains max 20 items', () => {
    clearHistory();
    
    // Add 25 scans
    for (let i = 0; i < 25; i++) {
        saveToHistory({
            address: `0x${i.toString().padStart(40, '0')}`,
            score: i,
            verdict: 'SAFE',
            evidence: [],
            scannedAt: new Date().toISOString()
        });
    }
    
    const history = getHistory();
    assert.equal(history.length, 20, 'Should keep only 20 most recent scans');
    
    // Most recent should be index 24
    assert.equal(history[0].score, 24, 'Most recent scan should be first');
    assert.equal(history[19].score, 5, 'Oldest kept scan should be at index 19');
});

test('saveToHistory - newest items first', () => {
    clearHistory();
    
    saveToHistory({ address: '0xAAAA', score: 10, verdict: 'SAFE', evidence: [] });
    saveToHistory({ address: '0xBBBB', score: 20, verdict: 'CAUTION', evidence: [] });
    saveToHistory({ address: '0xCCCC', score: 30, verdict: 'DANGER', evidence: [] });
    
    const history = getHistory();
    assert.equal(history.length, 3);
    assert.equal(history[0].address, '0xCCCC', 'Most recent first');
    assert.equal(history[1].address, '0xBBBB');
    assert.equal(history[2].address, '0xAAAA', 'Oldest last');
});

test('clearHistory - removes all history', () => {
    saveToHistory({ address: '0xTEST', score: 50, verdict: 'CAUTION', evidence: [] });
    
    clearHistory();
    
    const history = getHistory();
    assert.equal(history.length, 0);
});

test('generateShareUrl - creates URL with hash', () => {
    const address = '0x1234567890123456789012345678901234567890';
    const url = generateShareUrl(address);
    
    assert.ok(url.includes('#scan='), 'URL should contain #scan=');
    assert.ok(url.includes(address), 'URL should contain address');
    assert.ok(url.startsWith('https://mintspector.app/'), 'URL should start with origin');
});

test('parseUrlHash - extracts address from hash', () => {
    global.window.location.hash = '#scan=0x1234567890123456789012345678901234567890';
    
    const address = parseUrlHash();
    assert.equal(address, '0x1234567890123456789012345678901234567890');
});

test('parseUrlHash - returns null when no hash', () => {
    global.window.location.hash = '';
    
    const address = parseUrlHash();
    assert.equal(address, null);
});

test('parseUrlHash - returns null for invalid hash format', () => {
    global.window.location.hash = '#other=value';
    
    const address = parseUrlHash();
    assert.equal(address, null);
});

test('saveToHistory - stores evidence count', () => {
    clearHistory();
    
    const scan = {
        address: '0xTEST',
        score: 70,
        verdict: 'DANGER',
        evidence: [
            { check: 'a', level: 'danger', detail: 'A', points: 30 },
            { check: 'b', level: 'caution', detail: 'B', points: 12 },
            { check: 'c', level: 'safe', detail: 'C', points: 0 }
        ]
    };
    
    saveToHistory(scan);
    
    const history = getHistory();
    assert.equal(history[0].evidenceCount, 3);
});

console.log('All history.js tests passed ✓');
