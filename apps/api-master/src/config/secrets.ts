/**
 * Lecture des secrets obligatoires.
 *
 * Aucun secret n'a de valeur par défaut dans le code : une valeur écrite dans le
 * dépôt est connue de toute personne qui lit le dépôt, et suffit à fabriquer des
 * jetons ou à appeler les routes internes. Un secret manquant ou trop court
 * arrête le service au démarrage.
 */

export const MIN_SECRET_LENGTH = 32;

export class MissingSecretError extends Error {}

export function readRequiredSecret(name: string, env: NodeJS.ProcessEnv = process.env): string {
    const value = env[name]?.trim() ?? '';
    if (value.length < MIN_SECRET_LENGTH) {
        throw new MissingSecretError(
            `${name} manquant ou trop court (${MIN_SECRET_LENGTH} caractères minimum). ` +
            `Générez-en un avec : node -e "console.log(require('crypto').randomBytes(48).toString('hex'))"`
        );
    }
    return value;
}

export function getJwtSecret(): string {
    return readRequiredSecret('JWT_SECRET');
}

export function getInternalApiSecret(): string {
    return readRequiredSecret('INTERNAL_API_SECRET');
}
