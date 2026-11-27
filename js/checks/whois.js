/**
 * MintSpector — WHOIS Module
 * RDAP fetch + parse + fallback link
 */

const RDAP_ENDPOINTS = [
    'https://rdap.org/domain/',
    'https://rdap.verisign.com/net/v1/domain/'
];

/**
 * Extract registrable domain from URL
 * @param {string} url - Full URL or domain
 * @returns {string|null} Registrable domain or null if invalid
 */
export function extractDomain(url) {
    try {
        // If it's already just a domain without protocol
        if (!url.includes('://')) {
            url = 'https://' + url;
        }
        
        const urlObj = new URL(url);
        const hostname = urlObj.hostname;
        
        // Extract registrable domain (e.g., example.com from www.example.com)
        const parts = hostname.split('.');
        
        if (parts.length < 2) {
            return null;
        }
        
        // Return last two parts (domain + TLD)
        return parts.slice(-2).join('.');
    } catch (error) {
        return null;
    }
}

/**
 * Fetch RDAP data for a domain
 * @param {string} domain - Domain name (e.g., 'example.com')
 * @returns {Promise<Object>} {success, data, error}
 */
export async function fetchRdap(domain) {
    const errors = [];
    
    for (const endpoint of RDAP_ENDPOINTS) {
        try {
            const url = endpoint + domain;
            const response = await fetch(url, {
                headers: {
                    'Accept': 'application/json'
                },
                signal: AbortSignal.timeout(10000) // 10s timeout
            });
            
            if (!response.ok) {
                errors.push(`${endpoint}: HTTP ${response.status}`);
                continue;
            }
            
            const data = await response.json();
            return { success: true, data };
        } catch (error) {
            errors.push(`${endpoint}: ${error.message}`);
            // Try next endpoint
        }
    }
    
    // All endpoints failed
    return {
        success: false,
        error: `All RDAP endpoints failed:\n${errors.join('\n')}`
    };
}

/**
 * Parse RDAP data to extract relevant information
 * @param {Object} rdapData - Raw RDAP response
 * @returns {Object} {createdDate, registrant, entities, status}
 */
export function parseRdap(rdapData) {
    const result = {
        createdDate: null,
        registrant: null,
        entities: [],
        status: rdapData.status || []
    };
    
    // Extract creation date from events
    if (rdapData.events && Array.isArray(rdapData.events)) {
        const creationEvent = rdapData.events.find(
            event => event.eventAction === 'registration'
        );
        
        if (creationEvent && creationEvent.eventDate) {
            result.createdDate = creationEvent.eventDate;
        }
    }
    
    // Extract entities (registrant, admin, tech, etc.)
    if (rdapData.entities && Array.isArray(rdapData.entities)) {
        rdapData.entities.forEach(entity => {
            const entityInfo = {
                roles: entity.roles || [],
                handle: entity.handle || null,
                redacted: false
            };
            
            // Check if entity is redacted
            if (entity.vcardArray && Array.isArray(entity.vcardArray)) {
                // vcardArray format: ["vcard", [[field, params, type, value], ...]]
                const vcard = entity.vcardArray[1] || [];
                
                // Look for fn (formatted name)
                const fnField = vcard.find(field => field[0] === 'fn');
                if (fnField && fnField[3]) {
                    entityInfo.name = fnField[3];
                    
                    // Check if redacted
                    if (typeof fnField[3] === 'string' && 
                        (fnField[3].toLowerCase().includes('redacted') ||
                         fnField[3].toLowerCase().includes('privacy'))) {
                        entityInfo.redacted = true;
                    }
                }
            }
            
            // If entity has 'registrant' role
            if (entity.roles && entity.roles.includes('registrant')) {
                result.registrant = entityInfo;
            }
            
            result.entities.push(entityInfo);
        });
    }
    
    return result;
}

/**
 * Calculate domain age in days
 * @param {string} createdDate - ISO date string
 * @returns {number} Age in days
 */
export function getDomainAge(createdDate) {
    if (!createdDate) {
        return -1;
    }
    
    try {
        const created = new Date(createdDate);
        
        // Check if date is valid
        if (isNaN(created.getTime())) {
            return -1;
        }
        
        const now = new Date();
        const diffMs = now - created;
        const diffDays = Math.floor(diffMs / (1000 * 60 * 60 * 24));
        
        return diffDays;
    } catch (error) {
        return -1;
    }
}

/**
 * Check domain via RDAP
 * @param {string} domainOrUrl - Domain or URL to check
 * @returns {Promise<Object>} {status, domain, createdDate, ageDays, registrant, registrantRedacted, whoisLink}
 */
export async function checkDomain(domainOrUrl) {
    const domain = extractDomain(domainOrUrl);
    
    if (!domain) {
        return {
            status: 'invalid',
            domain: domainOrUrl,
            error: 'Invalid domain or URL',
            whoisLink: null
        };
    }
    
    const whoisLink = `https://www.whois.com/whois/${domain}`;
    
    // Fetch RDAP data
    const rdapResult = await fetchRdap(domain);
    
    if (!rdapResult.success) {
        return {
            status: 'unavailable',
            domain,
            error: rdapResult.error,
            whoisLink
        };
    }
    
    // Parse RDAP data
    const parsed = parseRdap(rdapResult.data);
    const ageDays = getDomainAge(parsed.createdDate);
    
    return {
        status: 'available',
        domain,
        createdDate: parsed.createdDate,
        ageDays,
        registrant: parsed.registrant,
        registrantRedacted: parsed.registrant ? parsed.registrant.redacted : false,
        whoisLink
    };
}

/**
 * Get domain check level
 * @param {Object} domainInfo - Result from checkDomain
 * @returns {Object} {level: 'safe'|'caution'|'unknown', points, detail}
 */
export function getDomainLevel(domainInfo) {
    if (domainInfo.status !== 'available') {
        return {
            level: 'unknown',
            points: 0,
            detail: `Domain check unavailable — check manually at ${domainInfo.whoisLink}`
        };
    }
    
    const evidence = [];
    let level = 'safe';
    let points = 0;
    
    // Check domain age
    if (domainInfo.ageDays >= 0 && domainInfo.ageDays < 30) {
        evidence.push(`Domain created ${domainInfo.ageDays} days ago (${domainInfo.createdDate})`);
        level = 'caution';
        points = 12;
    } else if (domainInfo.ageDays >= 30) {
        evidence.push(`Domain age: ${domainInfo.ageDays} days (${domainInfo.createdDate})`);
    } else {
        evidence.push('Domain creation date unknown');
    }
    
    // Check registrant
    if (domainInfo.registrantRedacted) {
        evidence.push('Registrant hidden — origin unverified');
        // Don't increase points, just note it
    }
    
    return {
        level,
        points,
        detail: evidence.join('; ')
    };
}
