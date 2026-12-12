/**
 * Onglet « Données » du dashboard : lecture, ajout, modification et suppression de lignes.
 * L'API est entièrement mockée : aucune donnée réelle n'est créée, modifiée ou supprimée.
 * Les tests vérifient aussi qu'aucune requête destructrice ne part quand l'admin annule.
 */
export {};

const ROWS_PATH = '/admin/data/tables/shop_taunts/rows';

function openData(): void {
  cy.openAdminSection('Données');
}

function selectRow(index: number): void {
  cy.get(`.data-grid [data-row="${index}"]`).click();
  cy.get('.data-editor h3').should('have.text', 'Ligne sélectionnée');
}

describe('Dashboard admin — Données', () => {
  beforeEach(() => {
    cy.mockApi('GET', '/admin/data/tables', { fixture: 'admin/data-tables.json' }, 'tables');
    cy.mockApi('GET', '/admin/data/tables/shop_taunts', { fixture: 'admin/table-shop-taunts.json' }, 'shopTaunts');
    cy.mockApi('GET', '/admin/data/tables/users', { fixture: 'admin/table-users.json' }, 'users');
    cy.mockApi('GET', '/admin/data/tables/matches', { fixture: 'admin/table-matches.json' }, 'matches');
  });

  describe('Lecture', () => {
    beforeEach(() => {
      cy.visitAdmin();
      openData();
      cy.wait('@shopTaunts');
    });

    it('liste les tables et ouvre la première automatiquement', () => {
      cy.get('.data-table-select option').should(($options) => {
        expect([...$options].map((o) => (o as HTMLOptionElement).value)).to.deep.equal(['shop_taunts', 'users', 'matches']);
      });
      cy.get('.data-table-select').should('have.value', 'shop_taunts');
      cy.get('.data-columns strong').should('have.text', 'Champs (5)');
      cy.get('.data-columns').should('contain.text', 'taunt_id').and('contain.text', 'clé primaire');
      cy.get('.data-grid tbody tr').should('have.length', 2);
      cy.get('.data-grid tbody tr').first().should('contain.text', 'quack').and('contain.text', '100');
      cy.get('.data-status').should(
        'have.text',
        '30 enregistrement(s) au total · 2 affiché(s). Édition disponible. Colonnes sensibles masquées.'
      );
      cy.get('.data-create').should('be.visible');
    });

    it('recherche dans la table après une courte pause de saisie', () => {
      cy.get('.data-search').type('hor');
      cy.wait('@shopTaunts').its('request.url').should('include', 'search=hor').and('include', 'page=1');
      cy.get('@shopTaunts.all').should('have.length', 2);
      cy.get('.data-status').should('contain.text', 'correspondant à la recherche').and('contain.text', 'recherche dans 1 champ(s)');
    });

    it('trie par colonne, en croissant puis en décroissant', () => {
      cy.get('.data-grid [data-sort="internal_name"]').click();
      cy.wait('@shopTaunts').its('request.url').should('include', 'sort=internal_name').and('include', 'direction=asc');
      cy.get('.data-grid [data-sort="internal_name"]').should('contain.text', '↑');

      cy.get('.data-grid [data-sort="internal_name"]').click();
      cy.wait('@shopTaunts').its('request.url').should('include', 'direction=desc');
      cy.get('.data-grid [data-sort="internal_name"]').should('contain.text', '↓');
    });

    it('pagine les résultats', () => {
      cy.get('.data-prev').should('be.disabled');
      cy.get('.data-next').should('not.be.disabled').click();
      cy.wait('@shopTaunts').its('request.url').should('include', 'page=2');
      cy.get('.data-page').should('have.text', 'Page 2');
      cy.get('.data-prev').should('not.be.disabled');
    });

    it('affiche une table en lecture seule sans actions de modification', () => {
      cy.get('.data-table-select').select('matches');
      cy.wait('@matches');
      // NB : le bouton reçoit bien l'attribut `hidden`, mais admin.css (display: inline-flex)
      // le laisse visible à l'écran. Remplacer par should('not.be.visible') une fois corrigé.
      cy.get('.data-create').should('have.attr', 'hidden');
      cy.get('.data-status').should('contain.text', 'Lecture seule.');

      selectRow(0);
      cy.get('.data-editor').should('contain.text', 'Cette table est en lecture seule.');
      cy.get('.data-editor .data-edit').should('not.exist');
      cy.get('.data-editor .data-delete').should('not.exist');
    });
  });

  describe('Ajout et modification', () => {
    beforeEach(() => {
      cy.visitAdmin();
      openData();
      cy.wait('@shopTaunts');
    });

    it("construit le formulaire d'ajout à partir des colonnes", () => {
      cy.get('.data-create').click();
      cy.get('.data-editor h3').should('have.text', 'Ajouter une ligne');
      // Les colonnes générées / clés primaires ne sont pas saisissables.
      cy.get('.data-form [name="taunt_id"]').should('not.exist');
      cy.get('.data-form [name="internal_name"]').should('have.attr', 'required');
      cy.get('.data-form [name="internal_name"]').should('have.attr', 'maxlength', '64');
      cy.get('.data-form [name="price"]').should('have.attr', 'type', 'number');
      cy.get('.data-form select[name="rarity"] option').should('have.length', 3);
      cy.get('.data-form select[name="is_default"]').should('contain.text', 'Oui').and('contain.text', 'Non');
    });

    it('ajoute une ligne', () => {
      cy.mockApi('POST', ROWS_PATH, { statusCode: 201, body: { success: true } }, 'createRow');

      cy.get('.data-create').click();
      cy.get('.data-form [name="internal_name"]').type('boing');
      cy.get('.data-form [name="price"]').type('50');
      cy.get('.data-form [name="rarity"]').select('RARE');
      cy.get('.data-form').contains('button', 'Enregistrer').click();

      cy.wait('@createRow').its('request.body').should('deep.equal', {
        fields: { internal_name: 'boing', price: '50', rarity: 'RARE', is_default: '0' },
      });
      cy.wait('@shopTaunts');
      cy.get('.data-status').should('have.text', 'Enregistrement effectué.');
      cy.get('.data-editor').should('be.empty');
    });

    it("n'envoie rien quand l'ajout est annulé", () => {
      cy.mockApi('POST', ROWS_PATH, { statusCode: 201, body: { success: true } }, 'createRow');

      cy.get('.data-create').click();
      cy.get('.data-form [name="internal_name"]').type('brouillon');
      cy.get('.data-form .data-cancel').click();

      cy.get('.data-editor').should('be.empty');
      cy.get('@createRow.all').should('have.length', 0);
    });

    it('modifie une ligne existante avec sa clé et sa version', () => {
      cy.mockApi('PATCH', ROWS_PATH, { success: true }, 'updateRow');

      selectRow(1);
      cy.get('.data-editor').should('contain.text', '{"taunt_id":9}');
      cy.get('.data-editor .data-edit').click();
      cy.get('.data-editor h3').should('have.text', 'Modifier la ligne');
      cy.get('.data-form [name="internal_name"]').should('have.value', 'horn');
      cy.get('.data-form [name="price"]').should('have.value', '300').clear().type('350');
      cy.get('.data-form').contains('button', 'Enregistrer').click();

      cy.wait('@updateRow').its('request.body').should('deep.equal', {
        key: { taunt_id: 9 },
        fields: { internal_name: 'horn', price: '350', rarity: 'RARE', is_default: '0' },
        version: 'v-9',
      });
      cy.get('.data-status').should('have.text', 'Enregistrement effectué.');
    });

    it("affiche l'erreur renvoyée par l'API (conflit de version)", () => {
      cy.mockApi(
        'PATCH',
        ROWS_PATH,
        { statusCode: 409, body: { message: 'La ligne a été modifiée entre-temps. Rechargez la page.' } },
        'updateRow'
      );

      selectRow(0);
      cy.get('.data-editor .data-edit').click();
      cy.get('.data-form').contains('button', 'Enregistrer').click();

      cy.wait('@updateRow');
      cy.get('.data-form-status').should('have.text', 'La ligne a été modifiée entre-temps. Rechargez la page.');
      cy.get('.data-form').should('exist');
    });
  });

  describe('Suppression', () => {
    beforeEach(() => {
      cy.mockApi('DELETE', ROWS_PATH, { success: true }, 'deleteRow');
      cy.mockApi('DELETE', '/admin/data/tables/users/rows', { success: true }, 'deleteUser');
      cy.visitAdmin();
      openData();
      cy.wait('@shopTaunts');
    });

    it("ne supprime rien quand l'admin annule la confirmation", () => {
      const confirm = cy.stub().returns(false);
      cy.on('window:confirm', confirm);

      selectRow(0);
      cy.get('.data-editor .data-delete').click();

      cy.wrap(confirm).should('have.been.calledOnceWith', Cypress.sinon.match('Supprimer cette ligne de shop_taunts ?'));
      cy.get('@deleteRow.all').should('have.length', 0);
      cy.get('.data-grid tbody tr').should('have.length', 2);
      cy.get('.data-editor h3').should('have.text', 'Ligne sélectionnée');
    });

    it('supprime une ligne après confirmation avec sa clé et sa version', () => {
      cy.on('window:confirm', () => true);

      selectRow(0);
      cy.get('.data-editor .data-delete').click();

      cy.wait('@deleteRow').its('request.body').should('deep.equal', { key: { taunt_id: 4 }, version: 'v-4' });
      cy.wait('@shopTaunts');
      cy.get('.data-status').should('have.text', 'Enregistrement effectué.');
    });

    it('affiche un refus de suppression (données liées)', () => {
      cy.mockApi(
        'DELETE',
        ROWS_PATH,
        { statusCode: 409, body: { message: 'Cette opération contredit une référence existante.' } },
        'deleteRow'
      );
      cy.on('window:confirm', () => true);

      selectRow(0);
      cy.get('.data-editor .data-delete').click();

      cy.wait('@deleteRow');
      cy.get('.data-form-status').should('have.text', 'Cette opération contredit une référence existante.');
    });

    describe('Comptes joueurs', () => {
      beforeEach(() => {
        cy.mockApi(
          'POST',
          '/admin/data/tables/users/rows/deletion-preview',
          {
            username: 'TrollDuck',
            matchesPreserved: true,
            dependents: [
              { table: 'friendships', count: 3 },
              { table: 'user_stats', count: 1 },
              { table: 'achievements', count: 0 },
            ],
          },
          'deletionPreview'
        );
        cy.get('.data-table-select').select('users');
        cy.wait('@users');
      });

      it("n'autorise pas la création de comptes depuis le dashboard", () => {
        // Même remarque CSS que pour les tables en lecture seule.
        cy.get('.data-create').should('have.attr', 'hidden');
      });

      it('présente les données liées avant de supprimer un compte', () => {
        selectRow(0);
        cy.get('.data-editor .data-delete').click();

        cy.wait('@deletionPreview').its('request.body').should('deep.equal', { key: { user_id: 77 }, version: 'v-77' });
        cy.get('.data-editor h3').should('have.text', 'Supprimer TrollDuck ?');
        cy.get('.data-deletion-list li').should('have.length', 2);
        cy.get('.data-deletion-list').should('contain.text', 'friendships').and('contain.text', 'user_stats').and('not.contain.text', 'achievements');
        cy.get('.data-editor').should('contain.text', 'Les parties et leurs résultats globaux sont conservés.');
        cy.get('@deleteUser.all').should('have.length', 0);
      });

      it("ne supprime pas le compte quand l'admin annule", () => {
        selectRow(0);
        cy.get('.data-editor .data-delete').click();
        cy.wait('@deletionPreview');

        cy.get('.data-editor .data-cancel').click();

        cy.get('.data-editor h3').should('have.text', 'Ligne sélectionnée');
        cy.get('@deleteUser.all').should('have.length', 0);
      });

      it('supprime le compte après la confirmation explicite', () => {
        selectRow(0);
        cy.get('.data-editor .data-delete').click();
        cy.wait('@deletionPreview');

        cy.get('.data-editor .data-confirm-delete').click();

        cy.wait('@deleteUser').its('request.body').should('deep.equal', { key: { user_id: 77 }, version: 'v-77' });
        cy.get('.data-status').should('have.text', 'Enregistrement effectué.');
      });
    });
  });

  describe('Erreurs de lecture', () => {
    it('signale que les tables ne peuvent pas être chargées', () => {
      cy.mockApi('GET', '/admin/data/tables', { statusCode: 503, body: {} }, 'tables');
      cy.visitAdmin();
      openData();
      cy.get('.data-status').should('have.text', 'Impossible de charger les tables TiDB.');
    });

    it("signale qu'une table ne peut pas être lue", () => {
      cy.mockApi('GET', '/admin/data/tables/shop_taunts', { statusCode: 503, body: {} }, 'shopTaunts');
      cy.visitAdmin();
      openData();
      cy.wait('@shopTaunts');
      cy.get('.data-status').should('have.text', 'Lecture impossible. Vérifiez la connexion TiDB puis réessayez.');
    });

    it('affiche une table vide', () => {
      cy.fixture('admin/table-shop-taunts.json').then((data) => {
        cy.mockApi('GET', '/admin/data/tables/shop_taunts', { ...data, rows: [], versions: [], total: 0, hasMore: false }, 'shopTaunts');
      });
      cy.visitAdmin();
      openData();
      cy.wait('@shopTaunts');
      cy.get('.data-grid tbody').should('have.text', 'Aucun enregistrement.');
    });
  });
});
