import { fakeJwt } from '../../support/commands';

const TOKEN_KEY = 'propjv:auth:token';

function visitAdminWithToken(): void {
  cy.visit('/admin', {
    onBeforeLoad(win) {
      win.localStorage.clear();
      win.localStorage.setItem(TOKEN_KEY, fakeJwt(1));
    },
  });
}

const accessMessage = () => cy.get('.admin-message [role="status"]');

describe('Dashboard admin — accès', () => {
  it('demande de se connecter quand aucune session n’existe', () => {
    cy.mockApi('GET', '/admin/session', { success: true, user: { username: 'X' } }, 'adminSession');
    cy.visit('/admin', { onBeforeLoad: (win) => win.localStorage.clear() });

    accessMessage().should('have.text', 'Connectez-vous depuis le jeu avec un compte administrateur, puis revenez sur /admin.');
    cy.get('.admin-message a').should('have.attr', 'href', '/');
    cy.get('.admin-shell').should('not.exist');
    cy.get('@adminSession.all').should('have.length', 0);
  });

  it('refuse un compte sans droits administrateur (403)', () => {
    cy.mockApi('GET', '/admin/session', { statusCode: 403, body: { message: 'Forbidden' } }, 'adminSession');
    visitAdminWithToken();

    cy.wait('@adminSession').its('request.headers.authorization').should('match', /^Bearer /);
    accessMessage().should('have.text', 'Accès refusé : ce compte ne dispose pas des droits administrateur.');
    cy.get('.admin-shell').should('not.exist');
  });

  it('signale une session expirée (401)', () => {
    cy.mockApi('GET', '/admin/session', { statusCode: 401, body: { message: 'Unauthorized' } }, 'adminSession');
    visitAdminWithToken();

    cy.wait('@adminSession');
    accessMessage().should('have.text', 'Votre session est invalide ou expirée. Reconnectez-vous depuis le jeu.');
  });

  it('propose de réessayer si la vérification échoue puis ouvre le dashboard', () => {
    cy.mockApi('GET', '/admin/session', { statusCode: 500, body: {} }, 'adminSession');
    visitAdminWithToken();
    cy.wait('@adminSession');
    accessMessage().should('have.text', 'La vérification est indisponible. Réessayez dans quelques instants.');

    cy.mockApi('GET', '/admin/session', { success: true, user: { username: 'AdminDuck' } }, 'adminSessionRetry');
    cy.mockApi('GET', '/admin/instances', { fixture: 'admin/instances.json' });
    cy.get('.admin-message').contains('button', 'Réessayer').click();

    cy.wait('@adminSessionRetry');
    cy.get('.admin-shell').should('be.visible');
    cy.get('#admin-user').should('have.text', 'AdminDuck');
  });

  it('rejette une réponse de session invalide', () => {
    cy.mockApi('GET', '/admin/session', { success: false }, 'adminSession');
    visitAdminWithToken();
    cy.wait('@adminSession');
    accessMessage().should('contain.text', 'La vérification est indisponible.');
  });

  it("n'affiche pas le jeu sur la route /admin", () => {
    cy.visitAdmin();
    cy.title().should('eq', 'PropJV — Administration');
    cy.get('#view-main').should('not.exist');
  });
});

describe('Dashboard admin — navigation', () => {
  beforeEach(() => {
    cy.visitAdmin();
  });

  it("affiche l'administrateur connecté et les 5 sections", () => {
    cy.get('#admin-user').should('have.text', 'AdminDuck');
    cy.get('.admin-sidebar nav button').should('have.length', 5).then(($buttons) => {
      expect([...$buttons].map((b) => b.textContent?.trim())).to.deep.equal([
        'Supervision',
        'Traçabilité',
        'Données',
        'Skins',
        'Diagnostic',
      ]);
    });
    cy.get('.admin-sidebar nav button[data-section="0"]').should('have.attr', 'aria-current', 'page');
    cy.get('.admin-content h2').should('have.text', 'Supervision');
    cy.get('.admin-return').should('have.attr', 'href', '/');
  });

  it('change de section et met à jour le titre et la sélection', () => {
    cy.mockApi('GET', '/admin/diagnostics', { fixture: 'admin/diagnostics.json' });

    cy.openAdminSection('Diagnostic');
    cy.get('.admin-sidebar nav button[data-section="4"]').should('have.attr', 'aria-current', 'page');
    cy.get('.admin-sidebar nav button[data-section="0"]').should('have.attr', 'aria-current', 'false');
    cy.get('.admin-content h2').should('be.focused');
    cy.get('.diagnostic-services').should('exist');
    cy.get('.instance-list').should('not.exist');
  });

  it("revient à l'écran d'accès si les droits sont retirés pendant la navigation", () => {
    cy.mockApi('GET', '/admin/data/tables', { statusCode: 403, body: {} });
    cy.mockApi('GET', '/admin/session', { statusCode: 403, body: {} }, 'adminSessionRevoked');

    // Clic direct : le panneau disparaît aussitôt, on n'attend pas le titre de la section.
    cy.get('.admin-sidebar nav').contains('button', 'Données').click();

    cy.wait('@adminSessionRevoked');
    accessMessage().should('have.text', 'Accès refusé : ce compte ne dispose pas des droits administrateur.');
    cy.get('.admin-shell').should('not.exist');
  });
});
