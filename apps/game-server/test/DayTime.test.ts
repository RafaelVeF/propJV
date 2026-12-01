import assert from 'node:assert/strict';
import test from 'node:test';
import { parseDayTimeArg, describeDayTime, type NetworkMessage } from '@prop-hunt/shared';
import { handleChatMessage, type ChatContext } from '../src/systems/chat.js';

test('parseDayTimeArg : moments prédéfinis, secondes, retour au cycle, valeurs invalides', () => {
    assert.equal(parseDayTimeArg('nuit'), 135);
    assert.equal(parseDayTimeArg('JOUR'), 37);
    assert.equal(parseDayTimeArg('crépuscule'), 82);
    assert.equal(parseDayTimeArg('aube'), 172);
    assert.equal(parseDayTimeArg('120'), 120);
    assert.equal(parseDayTimeArg('auto'), null);
    assert.equal(parseDayTimeArg('180'), 'invalid');
    assert.equal(parseDayTimeArg('-5'), 'invalid');
    assert.equal(parseDayTimeArg('minuit'), 'invalid');
    assert.equal(describeDayTime(null), 'cycle jour/nuit normal');
    assert.equal(describeDayTime(135), 'nuit (figé)');
});

function ctx(isHost: boolean) {
    const sent: string[] = [];
    const broadcast: NetworkMessage[] = [];
    let dayTime: number | null = null;
    const c = {
        ws: { send: (raw: string) => sent.push(JSON.parse(raw).payload.text) },
        playerId: 'p1',
        roomKey: 'ABCD',
        isHost,
        players: new Map([['p1', { id: 'p1', name: 'Hote' }]]),
        broadcastToRoom: (_k: string, msg: NetworkMessage) => broadcast.push(msg),
        getDayTime: () => dayTime,
        setDayTime: (v: number | null) => { dayTime = v; }
    } as unknown as ChatContext;
    return { c, sent, broadcast, get dayTime() { return dayTime; } };
}

test('/daytime nuit : l\'hôte fige la nuit pour tout le salon', () => {
    const t = ctx(true);
    handleChatMessage({ text: '/daytime nuit' }, t.c);
    assert.equal(t.dayTime, 135);
    assert.ok(t.broadcast.some(m => String((m.payload as { text?: string }).text).includes('nuit (figé)')));
});

test('/heure auto : relance le cycle ; sans argument : affiche l\'état', () => {
    const t = ctx(true);
    handleChatMessage({ text: '/daytime 90' }, t.c);
    assert.equal(t.dayTime, 90);
    handleChatMessage({ text: '/heure auto' }, t.c);
    assert.equal(t.dayTime, null);
    handleChatMessage({ text: '/daytime' }, t.c);
    assert.ok(t.sent.at(-1)?.includes('cycle jour/nuit normal'));
});

test('/daytime refusé pour un joueur qui n\'est pas l\'hôte', () => {
    const t = ctx(false);
    handleChatMessage({ text: '/daytime nuit' }, t.c);
    assert.equal(t.dayTime, null);
    assert.ok(t.sent.at(-1)?.includes("réservée à l'hôte"));
});
