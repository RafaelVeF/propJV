export {};

function openAudit(): void {
  cy.openAdminSection('Traçabilité');
}

const entries = () => cy.get('.audit-list .audit-entry');

describe('Dashboard admin — Traçabilité', () => {
  beforeEach(() => {
    cy.mockApi('GET', '/admin/audit/tables', { tables: ['shop_taunts', 'maps'] }, 'auditTables');
  });

  describe('Historique disponible', () => {
    beforeEach(() => {
      cy.mockApi('GET', '/admin/audit', { fixture: 'admin/audit.json' }, 'audit');
      cy.visitAdmin();
      openAudit();
      cy.wait('@audit');
    });

    it('liste les actions avec leur auteur et leur cible', () => {
      cy.get('.audit-status').should('contain.text', '3 action(s) enregistrée(s).');
      entries().should('have.length', 3);
      entries().eq(0).find('header strong').should('have.text', 'Modification · shop_taunts');
      entries().eq(1).find('header strong').should('have.text', 'Ajout · shop_taunts');
      entries().eq(2).find('header strong').should('have.text', 'Suppression · maps');
      entries().eq(0).find('header span').should('contain.text', 'AdminDuck (#1)');
      entries().eq(0).find('code').should('contain.text', '"taunt_id": 4');
    });

    it('affiche les valeurs avant / après une modification', () => {
      entries().eq(0).find('details').should('not.have.attr', 'open');
      entries().eq(0).find('summary').click();
      entries().eq(0).find('details').should('have.attr', 'open');
      entries().eq(0).find('.audit-snapshots section').eq(0).should('contain.text', 'Avant').and('contain.text', '"price": 100');
      entries().eq(0).find('.audit-snapshots section').eq(1).should('contain.text', 'Après').and('contain.text', '"price": 150');

      // Un ajout n'a pas d'état « avant ».
      entries().eq(1).find('summary').click();
      entries().eq(1).find('.audit-snapshots section').eq(0).find('pre').should('have.text', '—');
    });

    it('propose les tables auditées dans le filtre', () => {
      cy.wait('@auditTables');
      cy.get('.audit-table option').should(($options) => {
        expect([...$options].map((o) => (o as HTMLOptionElement).value)).to.deep.equal(['', 'shop_taunts', 'maps']);
      });
    });

    it('filtre par table et par action', () => {
      cy.wait('@auditTables');
      cy.get('.audit-table').select('maps');
      cy.wait('@audit').its('request.url').should('include', 'table=maps').and('include', 'page=1');

      cy.get('.audit-action').select('DELETE');
      cy.wait('@audit').its('request.url').should('include', 'table=maps').and('include', 'action=DELETE');
    });

    it('désactive la pagination quand tout tient sur une page', () => {
      cy.get('.audit-page').should('have.text', 'Page 1');
      cy.get('.audit-prev').should('be.disabled');
      cy.get('.audit-next').should('be.disabled');
    });
  });

  it('pagine un historique de plus de 25 actions', () => {
    cy.fixture('admin/audit.json').then((data) => {
      cy.mockApi('GET', '/admin/audit', { ...data, total: 60 }, 'audit');
    });
    cy.visitAdmin();
    openAudit();
    cy.wait('@audit');

    cy.get('.audit-next').should('not.be.disabled').click();
    cy.wait('@audit').its('request.url').should('include', 'page=2');
    cy.get('.audit-page').should('have.text', 'Page 2');
    cy.get('.audit-prev').should('not.be.disabled');

    cy.get('.audit-next').click();
    cy.wait('@audit').its('request.url').should('include', 'page=3');
    cy.get('.audit-next').should('be.disabled');

    cy.get('.audit-prev').click();
    cy.wait('@audit').its('request.url').should('include', 'page=2');
  });

  it("indique qu'aucune action ne correspond aux filtres", () => {
    cy.mockApi('GET', '/admin/audit', { entries: [], total: 0, page: 1 }, 'audit');
    cy.visitAdmin();
    openAudit();
    cy.wait('@audit');
    cy.get('.audit-list').should('have.text', 'Aucune action enregistrée pour ces filtres.');
  });

  it("explique comment réparer un historique indisponible", () => {
    cy.mockApi('GET', '/admin/audit', { statusCode: 503, body: { message: 'Journal indisponible' } }, 'audit');
    cy.visitAdmin();
    openAudit();
    cy.wait('@audit');
    cy.get('.audit-status').should('contain.text', 'Vérifiez que la migration 002_admin_audit.sql a été appliquée.');
  });
});
