import assert from 'node:assert/strict';
import test from 'node:test';
import { fetchAuthenticatedPlayerIdentity } from '../src/services/playerIdentityService.js';

const SECRET = 's'.repeat(40);

test('player identity comes from the authenticated API profile', async () => {
    let requestedUrl = '';
    let method = '';
    let secretHeader = '';
    let sentBody = '';
    const identity = await fetchAuthenticatedPlayerIdentity(
        'signed.jwt.token',
        'http://localhost:3000/',
        async (input, init) => {
            requestedUrl = String(input);
            method = init?.method ?? '';
            secretHeader = new Headers(init?.headers).get('x-internal-secret') ?? '';
            sentBody = String(init?.body ?? '');
            return new Response(JSON.stringify({
                success: true,
                user: { userId: 57, username: 'NomDepuisLaBase' }
            }), { status: 200, headers: { 'Content-Type': 'application/json' } });
        },
        SECRET
    );

    assert.equal(requestedUrl, 'http://localhost:3000/api/internal/sessions/resolve');
    assert.equal(method, 'POST');
    assert.equal(secretHeader, SECRET);
    assert.deepEqual(JSON.parse(sentBody), { token: 'signed.jwt.token' });
    assert.deepEqual(identity, { userId: 57, username: 'NomDepuisLaBase' });
});

test('invalid API sessions do not produce an authenticated lobby identity', async () => {
    const identity = await fetchAuthenticatedPlayerIdentity(
        'invalid.jwt.token',
        'http://localhost:3000',
        async () => new Response(JSON.stringify({ success: false }), { status: 401 }),
        SECRET
    );

    assert.equal(identity, null);
});

test('player identity extracts valid hunterColor and propColor from settings', async () => {
    const identity = await fetchAuthenticatedPlayerIdentity(
        'signed.jwt.token',
        'http://localhost:3000',
        async () =>
            new Response(
                JSON.stringify({
                    success: true,
                    user: {
                        userId: 12,
                        username: 'CanardRouge',
                        settings: JSON.stringify({
                            activeSeekerClassId: 1,
                            hunterColor: 'violet',
                            propColor: 'red',
                            droneColor: 'cowboy',
                            hunterHat: 'cowboy',
                            propHat: 'cowboy'
                        })
                    }
                }),
                { status: 200, headers: { 'Content-Type': 'application/json' } }
            ),
        SECRET
    );

    assert.deepEqual(identity, {
        userId: 12,
        username: 'CanardRouge',
        hunterColor: 'violet',
        propColor: 'red',
        droneColor: 'cowboy',
        hunterHat: 'cowboy',
        propHat: 'cowboy'
    });
});

test('a token that is not shaped like a JWT never reaches the API', async () => {
    let calls = 0;
    const fetcher = async () => {
        calls += 1;
        return new Response('{}', { status: 200 });
    };
    for (const token of ['', 'abc', 'a.b', 'a.b.c.d', 'a b.c.d', `${'a'.repeat(3000)}.b.c`]) {
        assert.equal(await fetchAuthenticatedPlayerIdentity(token, 'http://localhost:3000', fetcher, SECRET), null);
    }
    assert.equal(calls, 0);
});

test('without the internal secret no identity request is sent', async () => {
    let calls = 0;
    const identity = await fetchAuthenticatedPlayerIdentity(
        'signed.jwt.token',
        'http://localhost:3000',
        async () => {
            calls += 1;
            return new Response('{}', { status: 200 });
        },
        ''
    );
    assert.equal(identity, null);
    assert.equal(calls, 0);
});
