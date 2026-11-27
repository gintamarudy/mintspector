/**
 * Tests for js/checks/whois.js
 * Run with: node tests/whois.test.js
 */

import { test } from 'node:test';
import assert from 'node:assert/strict';
import { extractDomain, parseRdap, getDomainAge, getDomainLevel } from '../js/checks/whois.js';

test('extractDomain - extracts from full URL', () => {
    const domain = extractDomain('https://www.example.com/path');
    assert.equal(domain, 'example.com');
});

test('extractDomain - extracts from subdomain', () => {
    const domain = extractDomain('https://app.test.example.com');
    assert.equal(domain, 'example.com');
});

test('extractDomain - handles domain without protocol', () => {
    const domain = extractDomain('example.com');
    assert.equal(domain, 'example.com');
});

test('extractDomain - handles www prefix', () => {
    const domain = extractDomain('www.example.com');
    assert.equal(domain, 'example.com');
});

test('extractDomain - returns null for invalid input', () => {
    const domain = extractDomain('invalid');
    assert.equal(domain, null);
});

test('parseRdap - extracts creation date from events', () => {
    const rdapData = {
        events: [
            { eventAction: 'registration', eventDate: '2024-01-15T00:00:00Z' },
            { eventAction: 'last changed', eventDate: '2024-02-01T00:00:00Z' }
        ],
        entities: []
    };

    const parsed = parseRdap(rdapData);
    assert.equal(parsed.createdDate, '2024-01-15T00:00:00Z');
});

test('parseRdap - handles missing events', () => {
    const rdapData = {
        entities: []
    };

    const parsed = parseRdap(rdapData);
    assert.equal(parsed.createdDate, null);
});

test('parseRdap - extracts registrant entity', () => {
    const rdapData = {
        entities: [
            {
                roles: ['registrant'],
                handle: 'ABC123',
                vcardArray: ['vcard', [
                    ['fn', {}, 'text', 'John Doe']
                ]]
            }
        ]
    };

    const parsed = parseRdap(rdapData);
    assert.equal(parsed.registrant.name, 'John Doe');
    assert.equal(parsed.registrant.redacted, false);
});

test('parseRdap - detects redacted registrant', () => {
    const rdapData = {
        entities: [
            {
                roles: ['registrant'],
                vcardArray: ['vcard', [
                    ['fn', {}, 'text', 'REDACTED FOR PRIVACY']
                ]]
            }
        ]
    };

    const parsed = parseRdap(rdapData);
    assert.equal(parsed.registrant.redacted, true);
});

test('getDomainAge - calculates age in days', () => {
    // 10 days ago
    const tenDaysAgo = new Date();
    tenDaysAgo.setDate(tenDaysAgo.getDate() - 10);
    
    const age = getDomainAge(tenDaysAgo.toISOString());
    assert.ok(age >= 9 && age <= 11, `Expected ~10 days, got ${age}`);
});

test('getDomainAge - returns -1 for invalid date', () => {
    const age = getDomainAge('invalid-date');
    assert.equal(age, -1);
});

test('getDomainAge - returns -1 for null', () => {
    const age = getDomainAge(null);
    assert.equal(age, -1);
});

test('getDomainLevel - caution for young domain', () => {
    const domainInfo = {
        status: 'available',
        domain: 'example.com',
        ageDays: 15,
        createdDate: '2024-11-12T00:00:00Z',
        registrantRedacted: false,
        whoisLink: 'https://www.whois.com/whois/example.com'
    };

    const level = getDomainLevel(domainInfo);
    assert.equal(level.level, 'caution');
    assert.equal(level.points, 12);
    assert.match(level.detail, /created 15 days ago/);
});

test('getDomainLevel - safe for old domain', () => {
    const domainInfo = {
        status: 'available',
        domain: 'example.com',
        ageDays: 365,
        createdDate: '2023-11-27T00:00:00Z',
        registrantRedacted: false,
        whoisLink: 'https://www.whois.com/whois/example.com'
    };

    const level = getDomainLevel(domainInfo);
    assert.equal(level.level, 'safe');
    assert.equal(level.points, 0);
    assert.match(level.detail, /Domain age: 365 days/);
});

test('getDomainLevel - notes redacted registrant', () => {
    const domainInfo = {
        status: 'available',
        domain: 'example.com',
        ageDays: 100,
        createdDate: '2024-08-19T00:00:00Z',
        registrantRedacted: true,
        whoisLink: 'https://www.whois.com/whois/example.com'
    };

    const level = getDomainLevel(domainInfo);
    assert.match(level.detail, /Registrant hidden/);
});

test('getDomainLevel - unknown for unavailable status', () => {
    const domainInfo = {
        status: 'unavailable',
        domain: 'example.com',
        whoisLink: 'https://www.whois.com/whois/example.com'
    };

    const level = getDomainLevel(domainInfo);
    assert.equal(level.level, 'unknown');
    assert.equal(level.points, 0);
    assert.match(level.detail, /check manually/);
});

console.log('All whois.js tests passed ✓');
