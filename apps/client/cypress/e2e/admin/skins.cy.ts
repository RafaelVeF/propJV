/**
 * Onglet « Skins » : catalogue des palettes de couleurs (Hunter, Prop, Drone).
 * API mockée : aucune palette réelle n'est créée, modifiée ou archivée.
 */
export {};

const skinCard = (name: string) => cy.get('.skin-grid .skin-card').contains('h3', name).closest('.skin-card');

function openSkins(): void {
  cy.openAdminSection('Skins');
}

describe('Dashboard admin — Skins', () => {
  beforeEach(() => {
    cy.mockApi('GET', '/admin/palettes', { fixture: 'admin/palettes.json' }, 'palettesAdmin');
  });

  describe('Catalogue', () => {
    beforeEach(() => {
      cy.visitAdmin();
      openSkins();
      cy.wait('@palettesAdmin');
    });

    it('liste les palettes avec leur prix, leur mode et leur statut', () => {
      cy.get('.skin-color-status').should('have.text', '2 palettes actives · Hunter, Prop et Drone.');
      cy.get('.skin-grid .skin-card').should('have.length', 3);

      skinCard('Rouge').within(() => {
        cy.get('.skin-meta').first().should('have.text', 'red');
        cy.get('.skin-source-badge').should('have.text', 'Boutique');
        cy.get('.skin-card-facts').should('contain.text', '100 pièces').and('contain.text', 'Classique').and('contain.text', 'Active');
        cy.contains('.skin-meta', '#dc2626 · Couleur unie');
        cy.get('canvas[data-color-role="hunter"]').should('exist');
        cy.get('canvas[data-color-role="prop"]').should('exist');
      });
      skinCard('Violet').within(() => {
        cy.contains('.skin-meta', '#7c3aed → #38bdf8');
        cy.get('.skin-card-facts').should('contain.text', 'Dégradé').and('contain.text', 'Active');
        cy.contains('Aucune description.');
      });
    });

    it("distingue une palette archivée (pas de bouton Archiver)", () => {
      skinCard('Émeraude')
        .should('have.class', 'is-archived')
        .and('contain.text', 'Quête')
        .and('contain.text', 'Archivée')
        .find('[data-color-archive]')
        .should('not.exist');
      skinCard('Rouge').find('[data-color-archive]').should('exist');
    });
  });

  describe('Création et modification', () => {
    beforeEach(() => {
      cy.visitAdmin();
      openSkins();
      cy.wait('@palettesAdmin');
    });

    it('crée une nouvelle palette', () => {
      cy.mockApi('POST', '/admin/palettes', { statusCode: 201, body: { success: true } }, 'createPalette');

      cy.get('.skin-add').click();
      cy.get('.skin-editor').should('be.visible').find('h3').should('have.text', 'Nouvelle palette');
      cy.get('.skin-edit-form [name="colorId"]').should('not.have.attr', 'readonly');
      cy.get('.skin-edit-form [name="colorId"]').type('ocean_neon');
      cy.get('.skin-edit-form [name="price"]').clear().type('250');
      cy.get('.skin-edit-form [name="displayNameFr"]').type('Océan néon');
      cy.get('.skin-edit-form [name="displayNameEn"]').type('Neon ocean');
      cy.get('.skin-edit-form [name="mode"]').select('GRADIENT');
      cy.get('.skin-edit-form').contains('button', 'Enregistrer').click();

      cy.wait('@createPalette').its('request.body').should((body) => {
        expect(body).to.include({
          colorId: 'ocean_neon',
          price: 250,
          displayNameFr: 'Océan néon',
          displayNameEn: 'Neon ocean',
          mode: 'GRADIENT',
          unlockSource: 'SHOP',
          primaryHex: '#38bdf8',
          secondaryHex: '#7c3aed',
        });
      });
      cy.wait('@palettesAdmin');
      cy.get('.skin-editor').should('not.be.visible');
    });

    it('bloque un identifiant technique invalide avant tout envoi', () => {
      cy.mockApi('POST', '/admin/palettes', { statusCode: 201, body: { success: true } }, 'createPalette');

      cy.get('.skin-add').click();
      cy.get('.skin-edit-form [name="colorId"]').type('Ocean Neon!');
      cy.get('.skin-edit-form [name="displayNameFr"]').type('Océan');
      cy.get('.skin-edit-form [name="displayNameEn"]').type('Ocean');
      cy.get('.skin-edit-form').contains('button', 'Enregistrer').click();

      cy.get('.skin-edit-form [name="colorId"]').then(($input) => {
        expect(($input[0] as HTMLInputElement).validity.patternMismatch).to.equal(true);
      });
      cy.get('@createPalette.all').should('have.length', 0);
    });

    it("n'envoie rien quand l'édition est annulée", () => {
      cy.mockApi('POST', '/admin/palettes', { statusCode: 201, body: { success: true } }, 'createPalette');

      cy.get('.skin-add').click();
      cy.get('.skin-edit-form [name="colorId"]').type('brouillon');
      cy.get('.skin-form-actions .skin-cancel').click();

      cy.get('.skin-editor').should('not.be.visible');
      cy.get('@createPalette.all').should('have.length', 0);
    });

    it('modifie une palette existante sans changer son identifiant', () => {
      cy.mockApi('PUT', '/admin/palettes/1', { success: true }, 'updatePalette');

      skinCard('Rouge').find('[data-color-edit]').click();
      cy.get('.skin-editor h3').should('have.text', 'Modifier Rouge');
      cy.get('.skin-edit-form [name="colorId"]').should('have.value', 'red').and('have.attr', 'readonly');
      cy.get('.skin-edit-form [name="price"]').should('have.value', '100').clear().type('120');
      cy.get('.skin-edit-form').contains('button', 'Enregistrer').click();

      cy.wait('@updatePalette').its('request.body').should('include', { colorId: 'red', price: 120, displayNameFr: 'Rouge' });
      cy.get('.skin-editor').should('not.be.visible');
    });

    it("affiche la condition d'obtention d'une palette de succès en lecture seule", () => {
      skinCard('Émeraude').find('[data-color-edit]').click();
      cy.get('.skin-edit-form [name="achievementHint"]').should('have.value', 'Gagner 10 parties').and('have.attr', 'readonly');
    });

    it("affiche l'erreur renvoyée par l'API", () => {
      cy.mockApi('POST', '/admin/palettes', { statusCode: 409, body: { message: 'Ce nom technique existe déjà.' } }, 'createPalette');

      cy.get('.skin-add').click();
      cy.get('.skin-edit-form [name="colorId"]').type('red_bis');
      cy.get('.skin-edit-form [name="displayNameFr"]').type('Rouge bis');
      cy.get('.skin-edit-form [name="displayNameEn"]').type('Red bis');
      cy.get('.skin-edit-form').contains('button', 'Enregistrer').click();

      cy.wait('@createPalette');
      cy.get('.skin-form-status').should('have.text', 'Ce nom technique existe déjà.');
      cy.get('.skin-edit-form [type="submit"]').should('not.be.disabled');
      cy.get('.skin-editor').should('be.visible');
    });
  });

  describe('Archivage', () => {
    beforeEach(() => {
      cy.mockApi('DELETE', '/admin/palettes/1', { success: true }, 'archivePalette');
      cy.visitAdmin();
      openSkins();
      cy.wait('@palettesAdmin');
    });

    it("n'archive rien quand l'admin annule", () => {
      const confirm = cy.stub().returns(false);
      cy.on('window:confirm', confirm);

      skinCard('Rouge').find('[data-color-archive]').click();

      cy.wrap(confirm).should('have.been.calledOnceWith', 'Archiver « Rouge » ? Les propriétaires la conserveront.');
      cy.get('@archivePalette.all').should('have.length', 0);
      cy.get('.skin-grid .skin-card').should('have.length', 3);
    });

    it('archive une palette après confirmation', () => {
      cy.on('window:confirm', () => true);
      cy.fixture('admin/palettes.json').then((data) => {
        const palettes = data.palettes.map((p: { id: number }) => (p.id === 1 ? { ...p, isActive: false } : p));
        cy.mockApi('GET', '/admin/palettes', { palettes }, 'palettesAfterArchive');
      });

      skinCard('Rouge').find('[data-color-archive]').click();

      cy.wait('@archivePalette').then(({ request }) => {
        expect(request.method).to.equal('DELETE');
        expect(request.headers.authorization).to.match(/^Bearer /);
      });
      cy.wait('@palettesAfterArchive');
      skinCard('Rouge').should('have.class', 'is-archived').find('[data-color-archive]').should('not.exist');
      cy.get('.skin-color-status').should('have.text', '1 palettes actives · Hunter, Prop et Drone.');
    });
  });

  it('signale un catalogue indisponible', () => {
    cy.mockApi(
      'GET',
      '/admin/palettes',
      { statusCode: 503, body: { message: 'Catalogue de palettes indisponible. Appliquez la migration 005_dynamic_color_palettes.sql.' } },
      'palettesAdmin'
    );
    cy.visitAdmin();
    openSkins();
    cy.wait('@palettesAdmin');
    cy.get('.skin-color-status').should('contain.text', 'Appliquez la migration 005_dynamic_color_palettes.sql.');
  });
});
