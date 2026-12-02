import assert from 'node:assert/strict';
import test from 'node:test';
import { resolvePlayerName } from '../src/utils/playerIdentity.js';

test('authenticated database username replaces the anonymous WebSocket fallback', () => {
    const name = resolvePlayerName({
        userId: 42,
        authenticatedName: 'CompteDB',
        playerId: 'ed4c1234-5678'
    });

    assert.equal(name, 'CompteDB');
});

test('authenticated database username takes precedence over a client supplied name', () => {
    const name = resolvePlayerName({
        userId: 42,
        authenticatedName: 'CompteDB',
        customName: 'PseudoClient',
        playerId: 'ed4c1234-5678'
    });

    assert.equal(name, 'CompteDB');
});

test('guests can use a custom lobby name and retain the generated fallback', () => {
    assert.equal(resolvePlayerName({
        userId: null,
        customName: 'Invité',
        playerId: 'ed4c1234-5678'
    }), 'Invité');
    assert.equal(resolvePlayerName({ userId: null, playerId: 'ed4c1234-5678' }), 'Player_ed4c');
});

test('logging out never reuses the previous authenticated username', () => {
    const nameAfterLogout = resolvePlayerName({
        userId: null,
        authenticatedName: 'CompteDB',
        playerId: 'ed4c1234-5678'
    });

    assert.equal(nameAfterLogout, 'Player_ed4c');
});

test('guest names with HTML or special characters are refused (XSS)', async () => {
    const { sanitizeGuestName } = await import('../src/utils/playerIdentity.js');
    assert.equal(sanitizeGuestName('<img src=x onerror=alert(1)>'), undefined);
    assert.equal(sanitizeGuestName('a"b'), undefined);
    assert.equal(sanitizeGuestName('x'), undefined);
    assert.equal(sanitizeGuestName('x'.repeat(21)), undefined);
    assert.equal(sanitizeGuestName('  Jean   Pierre '), 'Jean Pierre');
    assert.equal(resolvePlayerName({ userId: null, customName: '<b>hack</b>', playerId: 'ed4c1234' }), 'Player_ed4c');
});

test('a guest cannot take the name of a registered account or of another player', async () => {
    const { makeGuestNameUnique } = await import('../src/utils/playerIdentity.js');
    assert.equal(makeGuestNameUnique('Alice', [], false), 'Alice');
    assert.equal(makeGuestNameUnique('Alice', [], true), 'Alice_invité');
    assert.equal(makeGuestNameUnique('alice', ['Alice'], false), 'alice_invité');
    assert.equal(makeGuestNameUnique('Alice', ['Alice', 'Alice_invité'], true), 'Alice_invité2');
});

test('WebSocket connections are refused from unknown web origins', async () => {
    const { isOriginAllowed, parseAllowedOrigins } = await import('../src/utils/wsSecurity.js');
    const allowed = parseAllowedOrigins('https://propjv.fr/, http://localhost:5173');
    assert.equal(isOriginAllowed('https://propjv.fr', allowed), true);
    assert.equal(isOriginAllowed('http://localhost:5173', allowed), true);
    assert.equal(isOriginAllowed('https://site-pirate.example', allowed), false);
    assert.equal(isOriginAllowed(undefined, allowed), true);
    assert.equal(isOriginAllowed('https://site-pirate.example', []), true);
});
