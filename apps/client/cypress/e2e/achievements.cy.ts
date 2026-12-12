function openAchievements(): void {
  cy.openFromMainMenu('achievements');
  cy.shouldBeOnView('view-achievements');
}

const achievementCard = (id: number) => cy.get(`#achievements-grid [data-achievement-id="${id}"]`);

describe('Succès', () => {
  describe('En invité', () => {
    beforeEach(() => {
      cy.mockApi('GET', '/achievements', { fixture: 'achievements.json' }, 'achievements');
      cy.visitAsGuest();
      openAchievements();
    });

    it('affiche un aperçu des succès et invite à se connecter', () => {
      cy.get('#ach-auth-prompt').should('be.visible');
      cy.get('#achievements-grid .achievement-card-wide').should('have.length.greaterThan', 0);
      cy.get('#achievements-grid .btn-claim-reward').should('not.exist');
      cy.get('#ach-banner-rewards').should('contain.text', '+0');
      cy.get('@achievements.all').should('have.length', 0);
    });

    it("ouvre la modale d'authentification depuis le bandeau", () => {
      cy.get('#btn-ach-login-cta').click();
      cy.get('#view-auth').should('have.class', 'active');
    });
  });

  describe('Connecté', () => {
    beforeEach(() => {
      cy.mockApi('GET', '/achievements', { fixture: 'achievements.json' }, 'achievements');
      cy.visitAsUser();
      openAchievements();
      cy.wait('@achievements');
    });

    it('affiche la progression et les statuts de chaque succès', () => {
      cy.get('#ach-auth-prompt').should('not.be.visible');
      cy.get('#ach-banner-counter').should('have.text', '2 / 3 Débloqués');
      cy.get('#ach-banner-percent-chip').should('have.text', '67%');
      cy.get('#ach-banner-rewards').should('contain.text', '+50');
      cy.get('#ach-unclaimed-notice').should('be.visible').and('contain.text', '1 récompense(s)');

      achievementCard(1).should('have.class', 'unlocked').and('contain.text', 'Récompense Récupérée');
      achievementCard(2).should('have.class', 'claimable').find('.btn-claim-reward').should('contain.text', 'RÉCLAMER +100');
      achievementCard(3).should('have.class', 'locked').and('contain.text', '20%').and('contain.text', 'En attente');
    });

    it('filtre les succès par catégorie', () => {
      cy.get('#ach-tabs-container [data-category="hunter"]').click();
      cy.get('#ach-tabs-container [data-category="hunter"]').should('have.class', 'active');
      cy.get('#achievements-grid .achievement-card-wide').should('have.length', 1);
      achievementCard(2).should('exist');

      cy.get('#ach-tabs-container [data-category="fun"]').click();
      cy.get('#achievements-grid').should('contain.text', 'Aucun succès trouvé dans cette catégorie.');

      cy.get('#ach-tabs-container [data-category="all"]').click();
      cy.get('#achievements-grid .achievement-card-wide').should('have.length', 3);
    });

    it('réclame une récompense', () => {
      cy.mockApi(
        'POST',
        '/achievements/2/claim',
        { success: true, achievementId: 2, rewardClaimed: 100, newCurrencyBalance: 1600 },
        'claim'
      );
      cy.fixture('achievements.json').then((data) => {
        const achievements = data.achievements.map((a: { id: number }) => (a.id === 2 ? { ...a, isClaimed: true } : a));
        cy.mockApi('GET', '/achievements', { ...data, achievements, unclaimedCount: 0 }, 'achievementsAfterClaim');
      });

      achievementCard(2).find('.btn-claim-reward').click();

      cy.wait('@claim');
      cy.get('#ach-toast-message').should('contain.text', '+100 pièces ajoutées à votre compte');
      cy.wait('@achievementsAfterClaim');
      achievementCard(2).should('not.have.class', 'claimable').and('contain.text', 'Récompense Récupérée');
      cy.get('#ach-unclaimed-notice').should('not.be.visible');
      cy.get('#ach-banner-rewards').should('contain.text', '+150');
    });

    it("affiche l'erreur si la réclamation échoue", () => {
      cy.mockApi(
        'POST',
        '/achievements/2/claim',
        { statusCode: 400, body: { success: false, message: 'Récompense déjà réclamée.' } },
        'claim'
      );

      achievementCard(2).find('.btn-claim-reward').click();

      cy.wait('@claim');
      cy.get('#ach-toast-message').should('contain.text', 'Erreur : Récompense déjà réclamée.');
      achievementCard(2).find('.btn-claim-reward').should('not.be.disabled').and('have.text', 'RÉCLAMER');
    });
  });

  it('propose de réessayer si le chargement échoue', () => {
    cy.mockApi('GET', '/achievements', { statusCode: 500, body: { success: false, message: 'Erreur interne.' } }, 'achievements');
    cy.visitAsUser();
    openAchievements();
    cy.wait('@achievements');

    cy.get('#achievements-grid').should('contain.text', 'Erreur interne.');
    cy.mockApi('GET', '/achievements', { fixture: 'achievements.json' }, 'achievementsRetry');
    cy.get('#btn-ach-retry').click();
    cy.wait('@achievementsRetry');
    cy.get('#achievements-grid .achievement-card-wide').should('have.length', 3);
  });

  it('déconnecte le joueur si la session est refusée (401)', () => {
    cy.mockApi('GET', '/achievements', { statusCode: 401, body: { success: false, message: 'Non autorisé' } }, 'achievements');
    cy.visitAsUser();
    openAchievements();
    cy.wait('@achievements');

    cy.get('#auth-status-label').should('have.text', 'CONNEXION');
    cy.window().its('localStorage').invoke('getItem', 'propjv:auth:token').should('be.null');
    // NB : la grille reste aujourd'hui bloquée sur « Chargement… » après cette déconnexion
    // (loadAchievements fait `return` sans re-rendu). À compléter avec
    // cy.get('#ach-auth-prompt').should('be.visible') une fois le bug corrigé.
  });
});
