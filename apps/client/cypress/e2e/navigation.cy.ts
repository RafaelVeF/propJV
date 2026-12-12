/**
 * Navigation du menu principal : chaque bouton ouvre la bonne vue
 * et le bouton RETOUR de cette vue ramène au menu.
 * (La partie locale et la visite libre sont du gameplay Phaser : non testées ici.)
 */
const MENU_ROUTES = [
  { nav: 'profile', view: 'view-profile', back: '#btn-back-main-from-profile-top' },
  { nav: 'locker', view: 'view-locker', back: '#btn-back-main-from-locker' },
  { nav: 'shop', view: 'view-shop', back: '#btn-back-main-from-shop-top' },
  { nav: 'friends', view: 'view-friends', back: '#btn-back-main-from-friends' },
  { nav: 'settings', view: 'view-settings', back: '#btn-back-main-from-settings' },
  { nav: 'how-to-play', view: 'view-how-to-play', back: '#btn-back-main-from-how-to-play' },
  { nav: 'stats', view: 'view-stats', back: '#btn-back-main-from-stats' },
  { nav: 'achievements', view: 'view-achievements', back: '#btn-back-main-from-achievements-top' },
] as const;

describe('Navigation du menu principal', () => {
  beforeEach(() => {
    cy.visitAsGuest();
  });

  MENU_ROUTES.forEach(({ nav, view, back }) => {
    it(`ouvre « ${nav} » puis revient au menu`, () => {
      cy.openFromMainMenu(nav);
      cy.shouldBeOnView(view);
      cy.get('#view-main').should('not.have.class', 'active');

      cy.get(back).click();
      cy.shouldBeOnView('view-main');
      cy.get(`#${view}`).should('have.class', 'hidden');
    });
  });

  it("n'affiche qu'une seule vue active à la fois", () => {
    cy.openFromMainMenu('settings');
    cy.shouldBeOnView('view-settings');
    cy.get('.view.active').should('have.length', 1);
  });
});

describe('Paramètres', () => {
  beforeEach(() => {
    cy.visitAsGuest();
    cy.openFromMainMenu('settings');
    cy.shouldBeOnView('view-settings');
  });

  it('indique le mode invité', () => {
    cy.get('#settings-account-pill').should('have.text', 'MODE INVITÉ');
    cy.get('#settings-account-username').should('have.text', 'SESSION INVITÉ');
  });

  it('règle le volume de la musique et le mémorise', () => {
    cy.get('#settings-volume-range').invoke('val', 35).trigger('input');
    cy.get('#settings-volume-value').should('have.text', '35%');
    cy.window().its('localStorage').invoke('getItem', 'propjv:music:volume').should('eq', '35');
  });

  it('coupe puis réactive la musique', () => {
    cy.get('#btn-settings-mute').then(($btn) => {
      // Normalise l'état de départ : son actif.
      if ($btn.attr('aria-pressed') === 'true') cy.wrap($btn).click();
    });
    cy.get('#btn-settings-mute').should('have.attr', 'aria-pressed', 'false');

    cy.get('#btn-settings-mute').click();
    cy.get('#btn-settings-mute').should('have.attr', 'aria-pressed', 'true').and('contain.text', 'ACTIVER LE SON');
    cy.get('#settings-volume-value').should('contain.text', 'MUET');
    cy.window().its('localStorage').invoke('getItem', 'propjv:music:muted').should('eq', 'true');

    cy.get('#btn-settings-mute').click();
    cy.get('#btn-settings-mute').should('have.attr', 'aria-pressed', 'false').and('contain.text', 'COUPER LE SON');
    cy.get('#settings-volume-value').should('not.contain.text', 'MUET');
  });

  it('règle le volume des effets sonores et le conserve après rechargement', () => {
    cy.get('#settings-sfx-range').invoke('val', 20).trigger('input');
    cy.get('#settings-sfx-value').should('have.text', '20%');
    cy.window().its('localStorage').invoke('getItem', 'propjv:sfx:volume').should('eq', '20');

    cy.reload();
    cy.get('#settings-sfx-range').should('have.value', '20');
    cy.get('#settings-sfx-value').should('have.text', '20%');
  });
});

describe('Paramètres (connecté)', () => {
  it('affiche le compte du joueur connecté', () => {
    cy.visitAsUser();
    cy.openFromMainMenu('settings');
    cy.get('#settings-account-pill').should('have.text', 'CYPRESSDUCK').and('have.class', 'is-auth');
    cy.get('#settings-account-username').should('have.text', 'CONNECTÉ EN TANT QUE CYPRESSDUCK');
    cy.get('#settings-account-desc').should('have.text', 'cypress@propjv.test');
  });
});

describe('Comment jouer', () => {
  it('présente les deux camps et les armes du Hunter', () => {
    cy.visitAsGuest();
    cy.openFromMainMenu('how-to-play');
    cy.shouldBeOnView('view-how-to-play');

    cy.get('#view-how-to-play .howto-camp-hunter').should('be.visible').and('contain.text', 'LES HUNTERS');
    cy.get('#view-how-to-play .howto-camp').should('have.length.at.least', 2);
    cy.get('#view-how-to-play .howto-weapon-icon').should('have.length', 3);
  });
});
