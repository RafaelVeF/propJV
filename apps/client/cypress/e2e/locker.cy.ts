function openLocker(): void {
  cy.openFromMainMenu('locker');
  cy.shouldBeOnView('view-locker');
}

const colorChoice = (id: string) => cy.get(`#locker-content-area [data-color-choice="${id}"]`);
const hatChoice = (id: string) => cy.get(`#locker-content-area [data-hat-choice="${id}"]`);

describe('Casier', () => {
  describe('En invité', () => {
    beforeEach(() => {
      cy.visitAsGuest();
      openLocker();
    });

    it("n'a accès qu'à la couleur de base", () => {
      cy.get('#locker-balance-val').should('have.text', '0');
      colorChoice('base').should('have.class', 'is-active').and('not.have.class', 'is-locked');
      colorChoice('red').should('have.class', 'is-locked');
    });

    it('refuse une couleur verrouillée et renvoie vers la boutique', () => {
      colorChoice('red').click();
      cy.get('#locker-toast')
        .should('have.class', 'show')
        .and('contain.text', 'achetez-la dans la Boutique');
      colorChoice('base').should('have.class', 'is-active');
      cy.get('@unmockedApi.all').should('have.length', 0);
    });

    it("bascule entre les dossiers Hunter et Prop", () => {
      cy.get('#locker-folder-shell').should('have.class', 'theme-hunter');
      cy.get('#locker-subtabs-bar [data-sub-tab="emotes"]').should('exist');

      cy.get('[data-role-tab="prop"]').click();
      cy.get('[data-role-tab="prop"]').should('have.class', 'active').and('have.attr', 'aria-selected', 'true');
      cy.get('#locker-folder-shell').should('have.class', 'theme-prop');
      cy.get('#locker-subtabs-bar [data-sub-tab="taunts"]').should('exist');
      cy.get('#locker-subtabs-bar [data-sub-tab="emotes"]').should('not.exist');
    });

    it('ouvre la boutique depuis le casier', () => {
      cy.get('#btn-goto-shop-from-locker').click();
      cy.shouldBeOnView('view-shop');
    });
  });

  describe('Connecté', () => {
    beforeEach(() => {
      cy.mockApi('GET', '/locker', { fixture: 'locker.json' }, 'locker');
      cy.visitAsUser();
      openLocker();
      cy.wait('@locker');
    });

    it('affiche le solde et les couleurs débloquées', () => {
      cy.get('#locker-balance-val').should('have.text', '1500');
      colorChoice('red').should('not.have.class', 'is-locked');
      colorChoice('black').should('have.class', 'is-locked');
    });

    it('équipe une couleur sur le Hunter', () => {
      cy.mockApi('PUT', '/locker/colors', { success: true, message: 'OK', hunterColor: 'red' }, 'saveColor');

      colorChoice('red').click();

      cy.wait('@saveColor').its('request.body').should('deep.equal', { hunterColor: 'red' });
      colorChoice('red').should('have.class', 'is-active').and('have.attr', 'aria-pressed', 'true');
      colorChoice('base').should('not.have.class', 'is-active');
      cy.get('#locker-toast').should('contain.text', 'Hunter : Rouge équipée !');
    });

    it('équipe une couleur sur le Prop', () => {
      cy.mockApi('PUT', '/locker/colors', { success: true, message: 'OK', propColor: 'red' }, 'saveColor');

      cy.get('[data-role-tab="prop"]').click();
      cy.get('#locker-subtabs-bar [data-sub-tab="color"]').click();
      colorChoice('red').click();

      cy.wait('@saveColor').its('request.body').should('deep.equal', { propColor: 'red' });
      cy.get('#locker-toast').should('contain.text', 'Prop : Rouge équipée !');
    });

    it('équipe un chapeau débloqué', () => {
      cy.mockApi('PUT', '/locker/equipment', { success: true, message: 'OK', hunterHat: 'cowboy' }, 'saveHat');

      cy.get('#locker-subtabs-bar [data-sub-tab="equipment"]').click();
      hatChoice('cowboy').click();

      cy.wait('@saveHat').its('request.body').should('deep.equal', { hunterHat: 'cowboy' });
      hatChoice('cowboy').should('have.class', 'is-active').and('contain.text', 'ÉQUIPÉ');
      cy.get('#locker-toast').should('contain.text', 'Hunter : Chapeau Cowboy !');
    });

    it('refuse un chapeau verrouillé', () => {
      cy.get('#locker-subtabs-bar [data-sub-tab="equipment"]').click();
      hatChoice('crown').click();
      cy.get('#locker-toast').should('contain.text', 'Chapeau verrouillé');
    });

    it("affiche l'erreur si la sauvegarde échoue", () => {
      cy.mockApi(
        'PUT',
        '/locker/colors',
        { statusCode: 500, body: { success: false, message: 'Sauvegarde impossible.' } },
        'saveColor'
      );

      colorChoice('red').click();

      cy.wait('@saveColor');
      cy.get('#locker-toast').should('contain.text', 'Sauvegarde impossible.');
    });
  });
});
