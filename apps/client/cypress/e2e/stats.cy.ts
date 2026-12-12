function openStats(): void {
  cy.openFromMainMenu('stats');
  cy.shouldBeOnView('view-stats');
}

const panel = (name: string) => cy.get(`#view-stats [data-panel="${name}"]`);

describe('Statistiques', () => {
  describe('En invité', () => {
    beforeEach(() => {
      cy.mockApi('GET', '/stats/me', { statusCode: 500, body: {} }, 'myStats');
    });

    it("n'affiche que les statistiques globales", () => {
      cy.mockApi('GET', '/stats/global', { fixture: 'stats-global.json' }, 'globalStats');
      cy.visitAsGuest();
      openStats();
      cy.wait('@globalStats');

      cy.get('#stats-brand-title').should('have.text', 'STATISTIQUES GLOBALES');
      cy.get('#stats-scope-switch').should('not.be.visible');
      cy.get('#stats-tactical-tabs').should('have.class', 'is-hidden-tabs');
      panel('global').should('have.class', 'is-active');
      panel('overview').should('not.have.class', 'is-active');
      cy.get('@myStats.all').should('have.length', 0);
    });

    it('affiche les classements Hiders et Seekers', () => {
      cy.mockApi('GET', '/stats/global', { fixture: 'stats-global.json' }, 'globalStats');
      cy.visitAsGuest();
      openStats();
      cy.wait('@globalStats');

      cy.get('#stats-lb-hiders-list .stats-lb-row').should('have.length', 2);
      cy.get('#stats-lb-hiders-list .stats-lb-row').first().within(() => {
        cy.get('.stats-lb-rank').should('have.text', '#1').and('have.class', 'is-rank-1');
        cy.get('.stats-lb-username').should('have.text', 'SneakyDuck');
        cy.get('.stats-lb-winrate').should('have.text', '75.0%');
      });
      cy.get('#stats-lb-seekers-list .stats-lb-row').should('have.length', 1).and('contain.text', 'EagleEye').and('contain.text', '83.3%');
      cy.get('#stats-lb-hiders-list .stats-me-tag').should('not.exist');
      cy.get('#stat-global-star-class-name').should('have.text', 'SNIPER');
    });

    it('affiche une erreur si les statistiques globales sont indisponibles', () => {
      cy.mockApi('GET', '/stats/global', { statusCode: 500, body: { success: false } }, 'globalStats');
      cy.visitAsGuest();
      openStats();
      cy.wait('@globalStats');

      cy.get('#stats-lb-hiders-list').should('contain.text', 'Statistiques indisponibles pour le moment.');
    });
  });

  describe('Connecté', () => {
    beforeEach(() => {
      cy.mockApi('GET', '/stats/global', { fixture: 'stats-global.json' }, 'globalStats');
      cy.mockApi('GET', '/stats/me', { fixture: 'stats-me.json' }, 'myStats');
    });

    it('affiche la vue d’ensemble personnelle', () => {
      cy.visitAsUser();
      openStats();
      cy.wait('@myStats').its('request.headers.authorization').should('match', /^Bearer /);

      cy.get('#stats-brand-title').should('have.text', 'STATISTIQUES');
      cy.get('#stats-scope-switch').should('be.visible');
      cy.get('#btn-scope-personal').should('have.class', 'is-active');
      panel('overview').should('have.class', 'is-active');

      cy.get('#stat-kpi-matches').should('have.text', '20');
      cy.get('#stat-kpi-winrate').should('have.text', '60%');
      cy.get('#stat-kpi-streak').should('have.text', '4');
      cy.get('#stat-kpi-score-sub').should('have.text', 'SCORE CUMULÉ : 1200 PTS');
      cy.get('#stat-kpi-wl-sub').should('have.text', '12 VICTOIRES · 8 DÉFAITES');
      cy.get('#btn-scope-admin').should('not.exist');
    });

    it('passe des stats personnelles aux stats globales et me met en évidence', () => {
      cy.visitAsUser();
      openStats();
      cy.wait('@myStats');

      cy.get('#btn-scope-global').click();
      cy.get('#btn-scope-global').should('have.class', 'is-active');
      panel('global').should('have.class', 'is-active');
      cy.get('#stats-tactical-tabs').should('have.class', 'is-hidden-tabs');

      cy.get('#stats-lb-hiders-list .stats-lb-row.is-current-user')
        .should('have.length', 1)
        .and('contain.text', 'CypressDuck')
        .find('.stats-me-tag')
        .should('have.text', 'VOUS');

      cy.get('#btn-scope-personal').click();
      panel('overview').should('have.class', 'is-active');
    });

    it('navigue entre les onglets personnels', () => {
      cy.visitAsUser();
      openStats();
      cy.wait('@myStats');

      cy.get('#stats-tactical-tabs [data-tab="roles"]').click();
      cy.get('#stats-tactical-tabs [data-tab="roles"]').should('have.class', 'is-active');
      panel('roles').should('have.class', 'is-active');
      panel('overview').should('not.have.class', 'is-active');

      cy.get('#stats-tactical-tabs [data-tab="archives"]').click();
      panel('archives').should('have.class', 'is-active');
      cy.get('#stats-recent-list .stats-match-row').should('have.length', 2);
    });

    it("ouvre le rapport d'une partie puis revient aux archives", () => {
      cy.mockApi('GET', '/stats/matches/1001', { fixture: 'match-details.json' }, 'matchDetails');
      cy.visitAsUser();
      openStats();
      cy.wait('@myStats');

      cy.get('#stats-tactical-tabs [data-tab="archives"]').click();
      cy.get('#stats-recent-list .stats-match-row[data-match-id="1001"]')
        .should('contain.text', 'VICTOIRE')
        .find('.stats-match-cta-btn')
        .click();

      cy.wait('@matchDetails');
      cy.get('#stats-archives-slider').should('have.class', 'is-report-open');
      cy.get('#stats-match-report-pane').should('have.attr', 'aria-hidden', 'false');
      cy.get('#stats-match-detail-root').should('contain.text', 'RAPPORT DE PARTIE #1001').and('contain.text', 'EagleEye');
      cy.get('#stats-back-btn-label').should('have.text', '← RETOUR AUX ARCHIVES');

      cy.get('#btn-back-main-from-stats').click();
      cy.get('#stats-archives-slider').should('not.have.class', 'is-report-open');
      cy.get('#stats-back-btn-label').should('have.text', '← RETOUR');
      cy.shouldBeOnView('view-stats');

      cy.get('#btn-back-main-from-stats').click();
      cy.shouldBeOnView('view-main');
    });

    it('affiche l’onglet administrateur pour un admin', () => {
      cy.fixture('stats-me.json').then((stats) => {
        cy.mockApi('GET', '/stats/me', { ...stats, isAdmin: true }, 'myStats');
      });
      cy.visitAsUser({ adminFlag: true });
      openStats();
      cy.wait('@myStats');

      cy.get('#btn-scope-admin').should('be.visible').and('have.text', 'ADMIN · ÉQUILIBRAGE');
    });

    it('affiche une bannière si les statistiques personnelles sont indisponibles', () => {
      cy.mockApi('GET', '/stats/me', { statusCode: 500, body: {} }, 'myStats');
      cy.visitAsUser();
      openStats();
      cy.wait('@myStats');

      cy.get('#stats-state-banner')
        .should('not.have.class', 'hidden')
        .and('contain.text', 'Statistiques indisponibles pour le moment.');
    });
  });
});
