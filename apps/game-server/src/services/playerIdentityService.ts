import {
    isValidCharacterColorId,
    isValidCharacterHatId,
    type CharacterColorId,
    type CharacterHatId
} from '@prop-hunt/shared';

export interface AuthenticatedPlayerIdentity {
    userId: number;
    username: string;
    skinId?: number;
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
    activeSeekerClassId?: unknown;
    hunterColor?: unknown;
    propColor?: unknown;
    droneColor?: unknown;
    hunterHat?: unknown;
    propHat?: unknown;
}

/** Validate the JWT through api-master and use the current database username. */
export async function fetchAuthenticatedPlayerIdentity(
    token: string,
    apiOrigin: string,
    fetcher: typeof fetch = fetch
): Promise<AuthenticatedPlayerIdentity | null> {
    const cleanToken = token.trim();
    let cleanOrigin = apiOrigin.trim();
    while (cleanOrigin.endsWith('/')) {
        cleanOrigin = cleanOrigin.slice(0, -1);
    }
    if (!cleanToken || !cleanOrigin) return null;

    try {
        const response = await fetcher(`${cleanOrigin}/api/auth/me`, {
            method: 'GET',
            headers: { Authorization: `Bearer ${cleanToken}` }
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
            const id = Number(parsedSettings.activeSeekerClassId);
            if (Number.isInteger(id) && id > 0) identity.skinId = id;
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
