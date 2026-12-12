import { fakeJwt } from '../support/commands';

const TOKEN_KEY = 'propjv:auth:token';
const USER_KEY = 'propjv:auth:user';

function openAuthModal(): void {
  cy.get('#btn-auth-status').click();
  cy.shouldBeOnView('view-auth');
}

function expectAlert(kind: 'error' | 'success' | 'info', message: string | RegExp): void {
  cy.get('#auth-alert').should('have.class', kind);
  if (typeof message === 'string') {
    cy.get('#auth-alert').should('contain.text', message);
  } else {
    cy.get('#auth-alert').invoke('text').should('match', message);
  }
}

describe('Authentification', () => {
  describe('Modale', () => {
    beforeEach(() => {
      cy.visitAsGuest();
      openAuthModal();
    });

    it("s'ouvre sur l'onglet connexion depuis le bouton CONNEXION", () => {
      cy.get('[data-auth-mode="login"]').should('have.class', 'active').and('have.attr', 'aria-selected', 'true');
      cy.get('#auth-form-login').should('be.visible');
      cy.get('#auth-form-register').should('have.class', 'hidden');
    });

    it('bascule entre connexion et inscription', () => {
      cy.get('[data-auth-mode="register"]').click();
      cy.get('[data-auth-mode="register"]').should('have.attr', 'aria-selected', 'true');
      cy.get('#auth-form-register').should('be.visible');
      cy.get('#auth-form-login').should('have.class', 'hidden');

      cy.get('[data-auth-mode="login"]').click();
      cy.get('#auth-form-login').should('be.visible');
      cy.get('#auth-form-register').should('have.class', 'hidden');
    });

    it('affiche et masque le mot de passe', () => {
      cy.get('#auth-login-password').should('have.attr', 'type', 'password');
      cy.get('[aria-controls="auth-login-password"]').click();
      cy.get('#auth-login-password').should('have.attr', 'type', 'text');
      cy.get('[aria-controls="auth-login-password"]')
        .should('have.text', 'Masquer')
        .and('have.attr', 'aria-pressed', 'true');
      cy.get('[aria-controls="auth-login-password"]').click();
      cy.get('#auth-login-password').should('have.attr', 'type', 'password');
    });

    it('revient au menu principal avec le bouton RETOUR', () => {
      cy.get('#btn-back-main-from-auth').click();
      cy.shouldBeOnView('view-main');
      cy.get('#view-auth').should('have.class', 'hidden');
    });
  });

  describe('Connexion', () => {
    beforeEach(() => {
      cy.visitAsGuest();
      openAuthModal();
    });

    it("refuse un pseudo trop court sans appeler l'API", () => {
      cy.get('#auth-login-username').type('ab');
      cy.get('#auth-login-password').type('motdepasse123');
      cy.get('#auth-login-submit').click();
      expectAlert('error', "Le nom d'utilisateur doit contenir au moins 3 caractères.");
      cy.get('@unmockedApi.all').should('have.length', 0);
    });

    it('refuse un mot de passe trop court', () => {
      cy.get('#auth-login-username').type('CypressDuck');
      cy.get('#auth-login-password').type('court');
      cy.get('#auth-login-submit').click();
      expectAlert('error', 'Le mot de passe doit contenir au moins 8 caractères.');
    });

    it('connecte le joueur et met à jour la barre du menu', () => {
      cy.fixture('user.json').then((user) => {
        cy.mockApi(
          'POST',
          '/auth/login',
          { success: true, message: 'Connexion réussie', token: fakeJwt(user.userId), user },
          'login'
        );
      });

      cy.get('#auth-login-username').type('  CypressDuck  ');
      cy.get('#auth-login-password').type('motdepasse123');
      cy.get('#auth-login-submit').click();

      cy.wait('@login').its('request.body').should('deep.equal', {
        username: 'CypressDuck',
        password: 'motdepasse123',
      });
      expectAlert('success', 'Bienvenue CypressDuck !');

      cy.shouldBeOnView('view-main');
      cy.get('#auth-status-label').should('have.text', 'CypressDuck');
      cy.get('#btn-auth-status').should('have.class', 'is-authenticated');
      cy.get('#btn-auth-logout').should('be.visible');
      cy.window().then((win) => {
        expect(win.localStorage.getItem(TOKEN_KEY)).to.be.a('string');
        expect(JSON.parse(win.localStorage.getItem(USER_KEY) ?? '{}')).to.have.property('username', 'CypressDuck');
      });
    });

    it("affiche le message d'erreur renvoyé par le serveur", () => {
      cy.mockApi(
        'POST',
        '/auth/login',
        { statusCode: 401, body: { success: false, message: 'Identifiants invalides.' } },
        'login'
      );

      cy.get('#auth-login-username').type('CypressDuck');
      cy.get('#auth-login-password').type('mauvaismotdepasse');
      cy.get('#auth-login-submit').click();

      cy.wait('@login');
      expectAlert('error', 'Identifiants invalides.');
      cy.get('#auth-login-submit').should('not.be.disabled').and('contain.text', 'SE CONNECTER');
      cy.shouldBeOnView('view-auth');
      cy.get('#auth-status-label').should('have.text', 'CONNEXION');
    });

    it('signale un serveur injoignable', () => {
      cy.mockApi('POST', '/auth/login', { forceNetworkError: true });

      cy.get('#auth-login-username').type('CypressDuck');
      cy.get('#auth-login-password').type('motdepasse123');
      cy.get('#auth-login-submit').click();

      expectAlert('error', 'Impossible de contacter le serveur.');
    });

    it('désactive le bouton pendant la requête', () => {
      cy.fixture('user.json').then((user) => {
        cy.mockApi('POST', '/auth/login', {
          statusCode: 200,
          delay: 800,
          body: { success: true, message: 'OK', token: fakeJwt(user.userId), user },
        });
      });

      cy.get('#auth-login-username').type('CypressDuck');
      cy.get('#auth-login-password').type('motdepasse123');
      cy.get('#auth-login-submit').click();

      cy.get('#auth-login-submit').should('be.disabled').and('have.text', 'PATIENTEZ...');
      expectAlert('info', 'Connexion en cours...');
      cy.get('#auth-login-submit').should('not.be.disabled');
    });
  });

  describe('Inscription', () => {
    beforeEach(() => {
      cy.visitAsGuest();
      openAuthModal();
      cy.get('[data-auth-mode="register"]').click();
    });

    function fillRegister(fields: { username?: string; email?: string; password?: string; confirm?: string }): void {
      const { username = 'NewDuck', email = 'new@propjv.test', password = 'motdepasse123', confirm = password } = fields;
      if (username) cy.get('#auth-register-username').type(username);
      if (email) cy.get('#auth-register-email').type(email);
      if (password) cy.get('#auth-register-password').type(password);
      if (confirm) cy.get('#auth-register-confirm').type(confirm);
      cy.get('#auth-register-submit').click();
    }

    it('refuse un pseudo avec des caractères interdits', () => {
      fillRegister({ username: 'Duck!!' });
      expectAlert('error', 'Le pseudo doit contenir 3 à 30 caractères');
    });

    it('refuse une adresse email invalide', () => {
      fillRegister({ email: 'pas-un-email' });
      expectAlert('error', 'Veuillez saisir une adresse email valide.');
    });

    it('refuse un mot de passe trop court', () => {
      fillRegister({ password: 'court' });
      expectAlert('error', 'Le mot de passe doit contenir entre 8 et 100 caractères.');
    });

    it('refuse des mots de passe différents', () => {
      fillRegister({ password: 'motdepasse123', confirm: 'motdepasse456' });
      expectAlert('error', 'Les mots de passe ne correspondent pas.');
      cy.get('@unmockedApi.all').should('have.length', 0);
    });

    it('crée le compte et connecte le joueur', () => {
      const user = { userId: 77, username: 'NewDuck', email: 'new@propjv.test', currencyBalance: 0 };
      cy.mockApi(
        'POST',
        '/auth/register',
        { statusCode: 201, body: { success: true, message: 'Compte créé', token: fakeJwt(77), user } },
        'register'
      );

      fillRegister({});

      cy.wait('@register').its('request.body').should('deep.equal', {
        username: 'NewDuck',
        email: 'new@propjv.test',
        password: 'motdepasse123',
      });
      expectAlert('success', 'Compte créé avec succès. Bienvenue NewDuck !');
      cy.shouldBeOnView('view-main');
      cy.get('#auth-status-label').should('have.text', 'NewDuck');
    });

    it('affiche une erreur si le pseudo est déjà pris', () => {
      cy.mockApi(
        'POST',
        '/auth/register',
        { statusCode: 409, body: { success: false, message: "Ce nom d'utilisateur est déjà utilisé." } },
        'register'
      );

      fillRegister({});

      cy.wait('@register');
      expectAlert('error', "Ce nom d'utilisateur est déjà utilisé.");
      cy.shouldBeOnView('view-auth');
    });
  });

  describe('Session', () => {
    it('restaure la session au rechargement', () => {
      cy.visitAsUser();
      cy.wait('@authMe');
      cy.get('#auth-status-label').should('have.text', 'CypressDuck');
      cy.get('#btn-auth-logout').should('be.visible');
    });

    it('déconnecte le joueur si le token est révoqué (401 sur /auth/me)', () => {
      cy.mockApi('GET', '/auth/me', { statusCode: 401, body: { success: false, message: 'Session expirée' } }, 'me');
      cy.fixture('user.json').then((user) => {
        cy.visit('/', {
          onBeforeLoad(win) {
            win.localStorage.setItem(TOKEN_KEY, fakeJwt(user.userId));
            win.localStorage.setItem(USER_KEY, JSON.stringify(user));
          },
        });
      });
      cy.wait('@me');

      cy.get('#auth-status-label').should('have.text', 'CONNEXION');
      cy.get('#btn-auth-logout').should('not.be.visible');
      cy.window().its('localStorage').invoke('getItem', TOKEN_KEY).should('be.null');
    });

    it('ouvre le profil au lieu de la modale quand le joueur est connecté', () => {
      cy.visitAsUser();
      cy.get('#btn-auth-status').click();
      cy.shouldBeOnView('view-profile');
    });

    it('déconnecte le joueur après confirmation', () => {
      cy.mockApi('POST', '/auth/logout', { success: true, message: 'Déconnecté' }, 'logout');
      cy.visitAsUser();
      cy.on('window:confirm', () => true);

      cy.get('#btn-auth-logout').click();

      cy.wait('@logout').its('request.headers.authorization').should('match', /^Bearer /);
      cy.get('#auth-status-label').should('have.text', 'CONNEXION');
      cy.get('#btn-auth-logout').should('not.be.visible');
      cy.window().its('localStorage').invoke('getItem', TOKEN_KEY).should('be.null');
    });

    it('garde la session si la déconnexion est annulée', () => {
      cy.visitAsUser();
      cy.on('window:confirm', () => false);

      cy.get('#btn-auth-logout').click();

      cy.get('#auth-status-label').should('have.text', 'CypressDuck');
      cy.window().its('localStorage').invoke('getItem', TOKEN_KEY).should('be.a', 'string');
    });
  });
});
