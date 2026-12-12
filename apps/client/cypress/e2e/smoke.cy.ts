describe('Démarrage du client', () => {
  it('affiche le menu principal en invité', () => {
    cy.visitAsGuest();
    cy.shouldBeOnView('view-main');
    cy.get('#auth-status-label').should('have.text', 'CONNEXION');
  });
});
