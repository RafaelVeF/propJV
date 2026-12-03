import {
    DEFAULT_SEEKER_MAX_HP,
    HUNTER_HITBOX_RADIUS,
    SEEKER_MISS_PENALTY
} from '@prop-hunt/shared';

export const GAME_CONFIG = {

    // Taux de rafraîchissement du serveur en ticks par seconde
    TICK_RATE: 20,
    // Intervalle de temps entre chaque tick en millisecondes
    TICK_INTERVAL: 1000 / 20,

    // Paramètres physiques du joueur
    PLAYER_SPEED: 200, // Vitesse de déplacement maximale du joueur en pixels par tick
    PLAYER_RADIUS: HUNTER_HITBOX_RADIUS, // Hitbox du chasseur (et des joueurs sans objet) : rayon 10 = diamètre 20
    VISION_RADIUS: 50, // Rayon de vision du joueur en pixels à adapter selon les tests

    // Points de vie des Seekers (valeur par défaut temporaire, future surcharge dynamique par carte)
    SEEKER_DEFAULT_MAX_HP: DEFAULT_SEEKER_MAX_HP,
    // Pénalité de PV infligée à un Seeker lorsqu'un tir ne touche aucun Hider
    MISS_PENALTY: SEEKER_MISS_PENALTY,

    // Paramètres physiques des projectiles
    PROJECTILE_SPEED: 400, // Vitesse de déplacement maximale du projectile en pixels par tick
    PROJECTILE_RADIUS: 4, // Taille de la hitbox du projectile en pixels

    // Debug : autorise la touche K (un joueur s'inflige des dégâts à lui-même). Mettre à false en production.
    DEBUG_SELF_DAMAGE: true,

    // Dimensions de la carte de jeu
    MAP_WIDTH: 800, // Largeur de la carte en pixels
    MAP_HEIGHT: 800, // Hauteur de la carte en pixels

};
