import {
    isValidCharacterColorId,
    isValidCharacterHatId,
    type CharacterColorId,
    type CharacterHatId
} from '@prop-hunt/shared';

export interface AuthenticatedPlayerIdentity {
    userId: number;
    username: string;
    hunterColor?: CharacterColorId;
    propColor?: CharacterColorId;
    droneColor?: CharacterColorId;
    hunterHat?: CharacterHatId;
    propHat?: CharacterHatId;
}

interface AuthMeResponse {
    success?: unknown;
    user?: {
        userId?: unknown;
        username?: unknown;
        settings?: unknown;
    };
}

interface RawUserSettings {
    hunterColor?: unknown;
    propColor?: unknown;
    droneColor?: unknown;
    hunterHat?: unknown;
    propHat?: unknown;
}

/** Forme d'un JWT (trois segments) : évite d'appeler l'API pour un jeton manifestement faux. */
const JWT_SHAPE = /^[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+$/;

/**
 * Validate the session through api-master and use the current database username.
 *
 * Passe par la route interne `/api/internal/sessions/resolve` (protégée par le secret partagé,
 * non soumise à la limite par IP) : l'ancienne route publique `/api/auth/me` comptait dans le
 * quota de 300 requêtes par minute de l'adresse du serveur de jeu, qu'un client malveillant
 * pouvait épuiser avec de faux jetons.
 */
export async function fetchAuthenticatedPlayerIdentity(
    token: string,
    apiOrigin: string,
    fetcher: typeof fetch = fetch,
    internalSecret: string = process.env.INTERNAL_API_SECRET?.trim() ?? ''
): Promise<AuthenticatedPlayerIdentity | null> {
    const cleanToken = token.trim();
    let cleanOrigin = apiOrigin.trim();
    while (cleanOrigin.endsWith('/')) {
        cleanOrigin = cleanOrigin.slice(0, -1);
    }
    if (!cleanToken || !cleanOrigin || !internalSecret) return null;
    if (cleanToken.length > 2048 || !JWT_SHAPE.test(cleanToken)) return null;

    try {
        const response = await fetcher(`${cleanOrigin}/api/internal/sessions/resolve`, {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'x-internal-secret': internalSecret
            },
            body: JSON.stringify({ token: cleanToken })
        });
        if (!response.ok) return null;

        const data = await response.json() as AuthMeResponse;
        const userId = Number(data.user?.userId);
        const username = typeof data.user?.username === 'string'
            ? data.user.username.trim()
            : '';
        if (data.success !== true || !Number.isInteger(userId) || userId <= 0 || !username) {
            return null;
        }

        let parsedSettings: RawUserSettings | null = null;
        const rawSettings = data.user?.settings;
        if (typeof rawSettings === 'string') {
            try {
                parsedSettings = JSON.parse(rawSettings) as RawUserSettings;
            } catch {
                parsedSettings = null;
            }
        } else if (rawSettings && typeof rawSettings === 'object') {
            parsedSettings = rawSettings as RawUserSettings;
        }

        const identity: AuthenticatedPlayerIdentity = { userId, username };
        if (parsedSettings) {
            if (isValidCharacterColorId(parsedSettings.hunterColor)) {
                identity.hunterColor = parsedSettings.hunterColor;
            }
            if (isValidCharacterColorId(parsedSettings.propColor)) {
                identity.propColor = parsedSettings.propColor;
            }
            if (isValidCharacterColorId(parsedSettings.droneColor)) {
                identity.droneColor = parsedSettings.droneColor;
            }
            if (isValidCharacterHatId(parsedSettings.hunterHat)) {
                identity.hunterHat = parsedSettings.hunterHat;
            }
            if (isValidCharacterHatId(parsedSettings.propHat)) {
                identity.propHat = parsedSettings.propHat;
            }
        }

        return identity;
    } catch {
        return null;
    }
}
