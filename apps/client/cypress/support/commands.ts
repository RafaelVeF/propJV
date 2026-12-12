/// <reference types="cypress" />
import type { StaticResponse } from 'cypress/types/net-stubbing';

type HttpMethod = 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
type AdminSection = 'Supervision' | 'Traçabilité' | 'Données' | 'Skins' | 'Diagnostic';

export interface MockUser {
  userId: number;
  username: string;
  email: string;
  currencyBalance?: number;
  [key: string]: unknown;
}

const TOKEN_STORAGE_KEY = 'propjv:auth:token';
const USER_STORAGE_KEY = 'propjv:auth:user';

function base64Url(value: string): string {
  // En base64, « = » n'apparaît qu'en remplissage final : on peut tous les retirer sans regex.
  return btoa(value).replaceAll('+', '-').replaceAll('/', '_').replaceAll('=', '');
}

/** Faux JWT non signé, valide côté client (exp en 2100) : suffisant puisque l'API est mockée. */
export function fakeJwt(userId = 42): string {
  const header = base64Url(JSON.stringify({ alg: 'HS256', typ: 'JWT' }));
  const payload = base64Url(JSON.stringify({ userId, exp: 4102444800 }));
  return `${header}.${payload}.signature-e2e`;
}

declare global {
  // eslint-disable-next-line @typescript-eslint/no-namespace
  namespace Cypress {
    interface Chainable {
      /** Mocke une route de l'API master (chemin relatif à /api). */
      mockApi(
        method: HttpMethod,
        path: string,
        response: Partial<StaticResponse> | Record<string, unknown>,
        alias?: string
      ): Chainable<null>;
      /** Ouvre le jeu en invité (aucune session en localStorage). */
      visitAsGuest(): Chainable<AUTWindow>;
      /** Ouvre le jeu avec une session déjà présente (token + utilisateur) et /auth/me mocké. */
      visitAsUser(user?: Partial<MockUser>): Chainable<AUTWindow>;
      /** Clique sur un bouton du menu principal identifié par son data-mm-nav. */
      openFromMainMenu(nav: string): Chainable<JQuery<HTMLElement>>;
      /** Vérifie qu'une vue (id DOM) est affichée et active. */
      shouldBeOnView(viewId: string): Chainable<JQuery<HTMLElement>>;
      /**
       * Ouvre le dashboard /admin avec une session administrateur mockée.
       * La section Supervision (ouverte par défaut) reçoit `instances` (fixture par défaut).
       */
      visitAdmin(options?: { username?: string; instances?: Partial<StaticResponse> }): Chainable<AUTWindow>;
      /** Clique sur une section de la barre latérale du dashboard (ex. « Données »). */
      openAdminSection(name: AdminSection): Chainable<JQuery<HTMLElement>>;
    }
  }
}

function isStaticResponse(value: object): value is Partial<StaticResponse> {
  return 'statusCode' in value || 'fixture' in value || 'body' in value || 'forceNetworkError' in value;
}

Cypress.Commands.add('mockApi', (method, path, response, alias) => {
  // Correspondance sur le chemin uniquement : les paramètres de requête (?page=…) sont ignorés.
  const api = new URL(Cypress.expose('apiUrl'));
  const staticResponse = isStaticResponse(response) ? response : { statusCode: 200, body: response };
  const chain = cy.intercept({ method, hostname: api.hostname, port: Number(api.port || 80), pathname: `/api${path}` }, staticResponse);
  return alias ? chain.as(alias) : chain;
});

/**
 * bootstrap.ts charge le jeu via un import() dynamique et initMainMenu() remet la classe
 * `active` sur le menu après 100 ms : on attend la fin de cette initialisation avant d'interagir,
 * sinon un clic trop rapide laisse le menu à la fois `active` et `hidden`.
 */
function waitForMainMenuReady(): void {
  cy.get('#view-main', { timeout: 15000 }).should('have.class', 'active');
  cy.wait(250);
}

Cypress.Commands.add('visitAsGuest', () => {
  cy.visit('/', {
    onBeforeLoad(win) {
      win.localStorage.clear();
    },
  });
  waitForMainMenuReady();
  return cy.window();
});

Cypress.Commands.add('visitAsUser', (overrides = {}) => {
  return cy.fixture<MockUser>('user.json').then((fixtureUser) => {
    const user = { ...fixtureUser, ...overrides };
    cy.mockApi('GET', '/auth/me', { success: true, message: 'OK', user }, 'authMe');
    cy.visit('/', {
      onBeforeLoad(win) {
        win.localStorage.clear();
        win.localStorage.setItem(TOKEN_STORAGE_KEY, fakeJwt(user.userId));
        win.localStorage.setItem(USER_STORAGE_KEY, JSON.stringify(user));
      },
    });
    waitForMainMenuReady();
    return cy.window();
  });
});

Cypress.Commands.add('openFromMainMenu', (nav) => {
  cy.shouldBeOnView('view-main');
  return cy.get(`#view-main [data-mm-nav="${nav}"]`).click();
});

Cypress.Commands.add('shouldBeOnView', (viewId) => {
  return cy.get(`#${viewId}`).should('have.class', 'active').and('not.have.class', 'hidden');
});

Cypress.Commands.add('visitAdmin', (options = {}) => {
  const { username = 'AdminDuck', instances = { fixture: 'admin/instances.json' } } = options;
  cy.mockApi('GET', '/admin/session', { success: true, user: { username } }, 'adminSession');
  cy.mockApi('GET', '/admin/instances', instances, 'adminInstances');
  cy.visit('/admin', {
    onBeforeLoad(win) {
      win.localStorage.clear();
      win.localStorage.setItem(TOKEN_STORAGE_KEY, fakeJwt(1));
    },
  });
  cy.wait('@adminSession');
  cy.get('.admin-shell').should('be.visible');
  return cy.window();
});

Cypress.Commands.add('openAdminSection', (name) => {
  cy.get('.admin-sidebar nav').contains('button', name).click();
  return cy.get('.admin-content h2').should('have.text', name);
});

export {};
