function openProfile(): void {
  cy.openFromMainMenu('profile');
  cy.shouldBeOnView('view-profile');
}

describe('Profil', () => {
  it("affiche une session invité vide", () => {
    cy.visitAsGuest();
    openProfile();

    cy.get('#profile-display-username').should('have.text', 'Invité');
    cy.get('#profile-session-status').should('have.text', 'Invité');
    cy.get('#profile-detail-userid').should('have.text', 'Session Invité');
    cy.get('#profile-detail-status').should('have.text', 'Invité temporaire');
    cy.get('#profile-score').should('have.text', '0');
    cy.get('#profile-detail-winratio').should('have.text', 'En attente de matchs');
  });

  it('affiche les informations et statistiques du joueur connecté', () => {
    cy.visitAsUser();
    openProfile();

    cy.get('#profile-display-username').should('have.text', 'CypressDuck');
    cy.get('#profile-session-status').should('have.text', 'Connecté');
    cy.get('#profile-rank-tag').should('have.text', 'Joueur • Membre');
    cy.get('#profile-coins-display .balance-amount').should('have.text', '1500');
    cy.get('#profile-score').should('have.text', '1200');
    cy.get('#profile-seeker-wins').should('have.text', '5 victoires');
    cy.get('#profile-hider-wins').should('have.text', '7 victoires');
    cy.get('#profile-total-wins').should('have.text', '12');
    cy.get('#profile-detail-userid').should('have.text', '#42');
    cy.get('#profile-detail-balance').should('have.text', '1500 pièces');
    cy.get('#profile-detail-winratio').should('have.text', '12 victoires enregistrées');
  });

  it('indique le rôle administrateur', () => {
    cy.visitAsUser({ adminFlag: true });
    openProfile();

    cy.get('#profile-rank-tag').should('have.text', 'Joueur • Administrateur');
    cy.get('#profile-detail-role').should('have.text', 'Administrateur PropJV');
  });

  it('rafraîchit le profil depuis /auth/me à l’ouverture', () => {
    cy.visitAsUser();
    cy.wait('@authMe');
    cy.fixture('user.json').then((user) => {
      cy.mockApi('GET', '/auth/me', { success: true, message: 'OK', user: { ...user, currencyBalance: 2000 } }, 'authMeRefresh');
    });

    openProfile();

    cy.wait('@authMeRefresh');
    cy.get('#profile-detail-balance').should('have.text', '2000 pièces');
  });

  describe('Accès rapides', () => {
    const SHORTCUTS = [
      { button: '#btn-hub-goto-locker', view: 'view-locker' },
      { button: '#btn-hub-goto-shop', view: 'view-shop' },
      { button: '#btn-hub-goto-achievements', view: 'view-achievements' },
      { button: '#btn-hub-goto-friends', view: 'view-friends' },
    ];

    SHORTCUTS.forEach(({ button, view }) => {
      it(`ouvre ${view} depuis le profil`, () => {
        cy.visitAsGuest();
        openProfile();
        cy.get(button).click();
        cy.shouldBeOnView(view);
        cy.get('#view-profile').should('have.class', 'hidden');
      });
    });
  });
});
