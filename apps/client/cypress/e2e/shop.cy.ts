function openShop(): void {
  cy.openFromMainMenu('shop');
  cy.shouldBeOnView('view-shop');
}

const card = (id: string) => cy.get(`#shop-catalog-tiles .fn-shop-card[data-shop-id="${id}"]`);

describe('Boutique', () => {
  describe('En invité', () => {
    beforeEach(() => {
      cy.visitAsGuest();
      openShop();
    });

    it("affiche un aperçu du catalogue sans appeler l'API", () => {
      cy.get('#shop-balance-amount').should('have.text', '0');
      cy.get('#shop-catalog-tiles .fn-shop-card').should('have.length.greaterThan', 0);
      cy.get('#shop-catalog-tiles .fn-shop-card[data-shop-cat="COLOR"]').should('exist');
      cy.get('#shop-catalog-tiles .fn-shop-card[data-shop-cat="HAT"]').should('exist');
      cy.get('@unmockedApi.all').should('have.length', 0);
    });

    it("demande de se connecter pour acheter un article", () => {
      cy.get('#shop-catalog-tiles .fn-shop-card[data-shop-cat="COLOR"]').first().click();
      cy.get('#shop-inspect-overlay').should('have.class', 'active');
      cy.get('#inspect-action-slot button')
        .should('be.disabled')
        .and('contain.text', 'Connectez-vous pour acheter');
    });

    it('filtre le catalogue par catégorie', () => {
      cy.get('[data-shop-filter="HAT"]').click();
      cy.get('[data-shop-filter="HAT"]').should('have.class', 'active');
      cy.get('[data-shop-filter="all"]').should('not.have.class', 'active');
      cy.get('#shop-catalog-tiles .fn-shop-card').should('have.length.greaterThan', 0).each(($card) => {
        expect($card.attr('data-shop-cat')).to.eq('HAT');
      });

      cy.get('[data-shop-filter="all"]').click();
      cy.get('#shop-catalog-tiles .fn-shop-card[data-shop-cat="COLOR"]').should('exist');
    });
  });

  describe('Connecté', () => {
    beforeEach(() => {
      cy.mockApi('GET', '/shop', { fixture: 'shop.json' }, 'shop');
      cy.visitAsUser();
      openShop();
      cy.wait('@shop');
    });

    it('affiche le solde et le statut de chaque article', () => {
      cy.get('#shop-balance-amount').should('have.text', '1500');
      card('color_red').should('have.class', 'is-owned').find('.fn-tile-price-tag').should('have.class', 'owned');
      card('color_black').find('.fn-tile-price-tag').should('have.class', 'can-afford').and('contain.text', '150');
      card('hat_crown').find('.fn-tile-price-tag').should('have.class', 'locked').and('contain.text', '5000');
    });

    it("affiche un message quand une catégorie est vide", () => {
      cy.get('[data-shop-filter="EMOTE"]').click();
      cy.get('#shop-catalog-tiles').should('contain.text', 'Aucun article disponible dans cette section.');
    });

    it("ouvre l'inspection d'un taunt avec son temps de recharge", () => {
      card('taunt_9').click();
      cy.get('#shop-inspect-overlay').should('have.class', 'active');
      cy.get('#inspect-item-title').should('have.text', 'KLAXON');
      cy.get('#inspect-item-category').should('have.text', 'RÉPLIQUE PROVOCATRICE');
      cy.get('#inspect-item-specs').should('be.visible').and('contain.text', '7 secondes');
    });

    it("ferme l'inspection avec la croix et avec Échap", () => {
      card('color_black').click();
      cy.get('#btn-close-inspect').click();
      cy.get('#shop-inspect-overlay').should('have.class', 'hidden');

      card('color_black').click();
      cy.get('#shop-inspect-overlay').should('have.class', 'active');
      cy.get('body').type('{esc}');
      cy.get('#shop-inspect-overlay').should('have.class', 'hidden');
    });

    it('achète un article et met à jour le solde', () => {
      cy.mockApi(
        'POST',
        '/shop/buy',
        { success: true, message: 'Achat effectué', newBalance: 1350 },
        'buy'
      );

      card('color_black').click();
      cy.get('#btn-inspect-buy').should('contain.text', 'ACHETER POUR 150').click();

      cy.wait('@buy').its('request.body').should('deep.equal', { category: 'COLOR', numericId: 2 });
      cy.get('#shop-toast').should('have.class', 'show').and('contain.text', 'Achat réussi ! « Noir »');
      cy.get('#shop-balance-amount').should('have.text', '1350');
      cy.get('#inspect-action-slot').should('contain.text', 'DÉJÀ POSSÉDÉ DANS LE CASIER');
      card('color_black').should('have.class', 'is-owned');
    });

    it("bloque l'achat si le solde est insuffisant", () => {
      card('hat_crown').click();
      cy.get('#btn-inspect-buy').should('not.exist');
      cy.get('#inspect-action-slot button').should('be.disabled').and('contain.text', 'Pièces insuffisantes (5000 pièces)');
    });

    it("affiche l'erreur renvoyée par le serveur lors d'un achat", () => {
      cy.mockApi(
        'POST',
        '/shop/buy',
        { statusCode: 400, body: { success: false, message: 'Article déjà possédé.' } },
        'buy'
      );

      card('color_black').click();
      cy.get('#btn-inspect-buy').click();

      cy.wait('@buy');
      cy.get('#shop-toast').should('contain.text', 'Article déjà possédé.');
      cy.get('#shop-balance-amount').should('have.text', '1500');
    });

    it('redirige vers le casier pour un article possédé', () => {
      cy.mockApi('GET', '/locker', { fixture: 'locker.json' });
      card('color_red').click();
      cy.get('#btn-inspect-goto-locker').should('contain.text', 'GÉRER DANS MON CASIER').click();
      cy.shouldBeOnView('view-locker');
    });
  });

  it("affiche une erreur si le catalogue ne peut pas être chargé", () => {
    cy.mockApi('GET', '/shop', { statusCode: 500, body: { success: false, message: 'Base de données indisponible.' } }, 'shop');
    cy.visitAsUser();
    openShop();
    cy.wait('@shop');
    cy.get('#shop-toast').should('contain.text', 'Base de données indisponible.');
  });
});
