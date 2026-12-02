import assert from 'node:assert/strict';
import test from 'node:test';
import { parseDayTimeArg, describeDayTime, parseTimeSpeedArg, describeTimeSpeed, type NetworkMessage } from '@prop-hunt/shared';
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
    let speed = 1;
    const c = {
        ws: { send: (raw: string) => sent.push(JSON.parse(raw).payload.text) },
        playerId: 'p1',
        roomKey: 'ABCD',
        isHost,
        commandsEnabled: true,
        players: new Map([['p1', { id: 'p1', name: 'Hote' }]]),
        broadcastToRoom: (_k: string, msg: NetworkMessage) => broadcast.push(msg),
        getDayTime: () => dayTime,
        setDayTime: (v: number | null) => { dayTime = v; },
        getDayTimeSpeed: () => speed,
        setDayTimeSpeed: (v: number) => { speed = v; }
    } as unknown as ChatContext;
    return { c, sent, broadcast, get dayTime() { return dayTime; }, get speed() { return speed; } };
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

test('parseTimeSpeedArg : multiplicateurs, retour à la normale, valeurs invalides', () => {
    assert.equal(parseTimeSpeedArg('4'), 4);
    assert.equal(parseTimeSpeedArg('x6'), 6);
    assert.equal(parseTimeSpeedArg('10x'), 10);
    assert.equal(parseTimeSpeedArg('0,5'), 0.5);
    assert.equal(parseTimeSpeedArg('normal'), 1);
    assert.equal(parseTimeSpeedArg('0.1'), 'invalid');
    assert.equal(parseTimeSpeedArg('50'), 'invalid');
    assert.equal(parseTimeSpeedArg('vite'), 'invalid');
    assert.equal(describeTimeSpeed(1), 'vitesse normale');
    assert.equal(describeTimeSpeed(4), '4 fois plus vite');
});

test('/timespeed : l\'hôte accélère le cycle, les autres joueurs sont refusés', () => {
    const t = ctx(true);
    handleChatMessage({ text: '/timespeed 6' }, t.c);
    assert.equal(t.speed, 6);
    assert.ok(t.broadcast.some(m => String((m.payload as { text?: string }).text).includes('6 fois plus vite')));
    handleChatMessage({ text: '/accelerer normal' }, t.c);
    assert.equal(t.speed, 1);

    const other = ctx(false);
    handleChatMessage({ text: '/timespeed 6' }, other.c);
    assert.equal(other.speed, 1);
});
