export {};

const service = (name: string) => cy.get('.diagnostic-services .diagnostic-service').contains('h3', name).closest('.diagnostic-service');

function openDiagnostics(): void {
  cy.openAdminSection('Diagnostic');
}

describe('Dashboard admin — Diagnostic', () => {
  it("affiche l'état de l'API et de ses dépendances", () => {
    cy.mockApi('GET', '/admin/diagnostics', { fixture: 'admin/diagnostics.json' }, 'diagnostics');
    cy.visitAdmin();
    openDiagnostics();
    cy.wait('@diagnostics');

    cy.get('.diagnostic-services .diagnostic-service').should('have.length', 3);
    service('API de jeu').within(() => {
      cy.get('.health').should('have.class', 'online').and('have.text', 'Opérationnel');
      cy.get('small').should('have.text', 'Uptime : 1 j 2 h 3 min');
    });
    service('TiDB').within(() => {
      cy.get('.health').should('have.text', 'Opérationnel');
      cy.get('small').should('have.text', '12,4 ms de latence');
    });
    service('MongoDB').within(() => {
      cy.get('.health').should('have.class', 'degraded').and('have.text', 'Dégradé');
      cy.get('p').should('have.text', 'Temps de réponse élevé.');
    });
    cy.get('.diagnostic-status').should('contain.text', 'Dernière vérification :').and('contain.text', 'toutes les 30 s');
  });

  it('résume les instances de jeu à partir du dernier heartbeat', () => {
    cy.mockApi('GET', '/admin/diagnostics', { fixture: 'admin/diagnostics.json' }, 'diagnostics');
    cy.visitAdmin();
    openDiagnostics();
    cy.wait('@diagnostics');

    cy.get('.diagnostic-summary').should('have.text', '2 instance(s) · 1 en ligne · 0 signal(s) retardé(s) · 1 hors ligne');
    cy.get('.diagnostic-instance').should('have.length', 2);
    cy.get('.diagnostic-instance').first().within(() => {
      cy.get('h4').should('have.text', 'Paris #1');
      cy.contains('dt', 'Joueurs en salon').next('dd').should('have.text', '8');
      cy.contains('dt', 'CPU').next('dd').should('have.text', '23,5 %');
    });
    cy.get('.diagnostic-instance').last().find('.health').should('have.text', 'Hors ligne');
  });

  it('relance les vérifications avec le bouton Actualiser', () => {
    cy.mockApi('GET', '/admin/diagnostics', { fixture: 'admin/diagnostics.json' }, 'diagnostics');
    cy.visitAdmin();
    openDiagnostics();
    cy.wait('@diagnostics');
    cy.get('.diagnostic-refresh').should('not.be.disabled');

    cy.fixture('admin/diagnostics.json').then((data) => {
      const recovered = {
        ...data,
        dependencies: data.dependencies.map((d: { name: string }) =>
          d.name === 'MongoDB' ? { ...d, health: 'online', latencyMs: 20, message: 'Base documentaire joignable.' } : d
        ),
      };
      cy.mockApi('GET', '/admin/diagnostics', recovered, 'diagnosticsRefresh');
    });
    cy.get('.diagnostic-refresh').click();

    cy.wait('@diagnosticsRefresh');
    service('MongoDB').find('.health').should('have.text', 'Opérationnel');
  });

  it("garde les services visibles quand seule la supervision des instances est en panne", () => {
    cy.mockApi('GET', '/admin/diagnostics', { fixture: 'admin/diagnostics.json' }, 'diagnostics');
    cy.visitAdmin({ instances: { statusCode: 503, body: { success: false } } });
    openDiagnostics();
    cy.wait('@diagnostics');

    cy.get('.diagnostic-services .diagnostic-service').should('have.length', 3);
    cy.get('.diagnostic-instance-list').should('contain.text', 'La supervision des instances est indisponible.');
  });

  it('signale des diagnostics de service indisponibles', () => {
    cy.mockApi('GET', '/admin/diagnostics', { statusCode: 503, body: {} }, 'diagnostics');
    cy.visitAdmin();
    openDiagnostics();
    cy.wait('@diagnostics');

    cy.get('.diagnostic-services').should('contain.text', 'Les diagnostics de service sont momentanément indisponibles.');
    cy.get('.diagnostic-status').should('have.text', 'La vérification des services a échoué. Réessayez dans quelques instants.');
    cy.get('.diagnostic-summary').should('contain.text', '2 instance(s)');
  });
});
