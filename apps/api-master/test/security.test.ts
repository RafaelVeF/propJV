import { describe, it } from 'node:test';
import assert from 'node:assert';
import jwt from 'jsonwebtoken';
import {
    createSession,
    hashSessionId,
    readSessionId,
    resolveSession,
    type SessionStore
} from '../src/services/sessions.js';
import { readRequiredSecret, MissingSecretError } from '../src/config/secrets.js';
import { clampReportPlayer, REPORT_LIMITS } from '../src/services/matchReportService.js';

const SECRET = 'a'.repeat(64);

/** Fausse base : une table de sessions en mémoire. */
function memoryStore() {
    const sessions = new Map<string, { userId: number; revoked: boolean; expired: boolean }>();
    const users = new Map<number, { username: string; admin: boolean }>([
        [1, { username: 'admin', admin: true }],
        [7, { username: 'alice', admin: false }]
    ]);
    const store: SessionStore = {
        async query<T>(sql: string, params: unknown[] = []): Promise<[T, unknown]> {
            if (sql.startsWith('INSERT INTO user_sessions')) {
                sessions.set(String(params[0]), { userId: Number(params[1]), revoked: false, expired: false });
                return [[] as T, null];
            }
            if (sql.includes('FROM user_sessions s')) {
                const s = sessions.get(String(params[0]));
                const u = s ? users.get(s.userId) : undefined;
                const rows = s && u && !s.revoked && !s.expired
                    ? [{ user_id: s.userId, username: u.username, admin_flag: u.admin ? 1 : 0 }]
                    : [];
                return [rows as T, null];
            }
            if (sql.startsWith('UPDATE user_sessions')) {
                const s = sessions.get(String(params[0]));
                if (s) s.revoked = true;
                return [[] as T, null];
            }
            return [[] as T, null];
        }
    };
    return { store, sessions };
}

describe('Sécurité - sessions en base', () => {
    it('1. une connexion normale retrouve le joueur depuis la base', async () => {
        const { store } = memoryStore();
        const token = await createSession({ userId: 7, username: 'alice' }, 'test', store, SECRET);
        const user = await resolveSession(token, store, SECRET);
        assert.strictEqual(user?.userId, 7);
        assert.strictEqual(user?.username, 'alice');
        assert.strictEqual(user?.isAdmin, false);
    });

    it('2. un jeton forgé avec la bonne clé mais sans session est refusé (attaque du professeur)', async () => {
        const { store } = memoryStore();
        const forged = jwt.sign({ userId: 1, username: 'admin' }, SECRET, { expiresIn: '1h' });
        assert.strictEqual(await resolveSession(forged, store, SECRET), null);

        const forgedWithSid = jwt.sign({ sid: 'x'.repeat(43), userId: 1, username: 'admin' }, SECRET);
        assert.strictEqual(await resolveSession(forgedWithSid, store, SECRET), null);
    });

    it('3. modifier le userId du jeton ne change pas l\'identité : elle vient de la session', async () => {
        const { store } = memoryStore();
        const token = await createSession({ userId: 7, username: 'alice' }, 'test', store, SECRET);
        const sid = readSessionId(token, SECRET)!;
        const tampered = jwt.sign({ sid, userId: 1, username: 'admin' }, SECRET);
        const user = await resolveSession(tampered, store, SECRET);
        assert.strictEqual(user?.userId, 7);
        assert.strictEqual(user?.isAdmin, false);
    });

    it('4. une session révoquée (déconnexion) ne marche plus', async () => {
        const { store, sessions } = memoryStore();
        const token = await createSession({ userId: 7, username: 'alice' }, 'test', store, SECRET);
        sessions.get(hashSessionId(readSessionId(token, SECRET)!))!.revoked = true;
        assert.strictEqual(await resolveSession(token, store, SECRET), null);
    });

    it('5. un jeton signé avec une autre clé, ou en "alg: none", est refusé', async () => {
        const { store } = memoryStore();
        const token = await createSession({ userId: 7, username: 'alice' }, 'test', store, 'b'.repeat(64));
        assert.strictEqual(await resolveSession(token, store, SECRET), null);
        const unsigned = jwt.sign({ sid: 'x'.repeat(43) }, '', { algorithm: 'none' });
        assert.strictEqual(readSessionId(unsigned, SECRET), null);
    });

    it('6. la base ne stocke que l\'empreinte de l\'identifiant de session', async () => {
        const { store, sessions } = memoryStore();
        const token = await createSession({ userId: 7, username: 'alice' }, 'test', store, SECRET);
        const sid = readSessionId(token, SECRET)!;
        assert.ok(!sessions.has(sid));
        assert.ok(sessions.has(hashSessionId(sid)));
    });
});

describe('Sécurité - secrets obligatoires', () => {
    it('7. un secret absent ou trop court est refusé, sans valeur par défaut', () => {
        assert.throws(() => readRequiredSecret('JWT_SECRET', {}), MissingSecretError);
        assert.throws(() => readRequiredSecret('JWT_SECRET', { JWT_SECRET: 'court' }), MissingSecretError);
        assert.strictEqual(readRequiredSecret('JWT_SECRET', { JWT_SECRET: SECRET }), SECRET);
    });
});

describe('Sécurité - plafonds des rapports de partie', () => {
    it('8. un rapport ne peut pas créditer des milliers de pièces', () => {
        const p = clampReportPlayer({ currencyEarned: 999_999, scoreEarned: 1e9, eliminations: 500 }, 4, 300);
        assert.strictEqual(p.eliminations, 3);
        assert.strictEqual(p.currencyEarned, REPORT_LIMITS.maxCurrencyBase + 3 * REPORT_LIMITS.currencyPerElimination);
        assert.strictEqual(p.scoreEarned, REPORT_LIMITS.maxScore);
    });

    it('9. les valeurs normales du barème passent sans changement', () => {
        const p = clampReportPlayer({ currencyEarned: 75, scoreEarned: 900, eliminations: 0, survivalTimeSec: 120 }, 8, 300);
        assert.strictEqual(p.currencyEarned, 75);
        assert.strictEqual(p.scoreEarned, 900);
        assert.strictEqual(p.survivalTimeSec, 120);
    });

    it('10. valeurs négatives ou invalides ramenées à 0', () => {
        const p = clampReportPlayer({ currencyEarned: -50, damageDealt: Number.NaN }, 2, 60);
        assert.strictEqual(p.currencyEarned, 0);
        assert.strictEqual(p.damageDealt, 0);
    });
});
