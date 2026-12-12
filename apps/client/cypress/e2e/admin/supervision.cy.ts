export {};

const card = (id: string) => cy.get(`.instance-list .instance-card[data-id="${id}"]`);
const metric = (label: string) => cy.get('.instance-detail .metric').contains('dt', label).next('dd');

describe('Dashboard admin — Supervision', () => {
  describe('Instances disponibles', () => {
    beforeEach(() => {
      cy.visitAdmin();
      cy.wait('@adminInstances').its('request.headers.authorization').should('match', /^Bearer /);
    });

    it('affiche le résumé global des instances en ligne', () => {
      cy.get('.monitor-summary').should('have.text', '1 instance(s) en ligne · 12 connexion(s) · 2 salon(s) signalé(s)');
      cy.get('.monitor-status').should('contain.text', 'Mis à jour à');
    });

    it('liste les instances avec leur état de santé', () => {
      cy.get('.instance-list .instance-card').should('have.length', 2);
      card('srv-paris-1')
        .should('have.attr', 'aria-pressed', 'true')
        .and('contain.text', 'Paris #1')
        .and('contain.text', '12 connexion(s) · 2 salon(s)')
        .and('contain.text', '8 joueur(s) dans les salons')
        .find('.health')
        .should('have.class', 'online')
        .and('have.text', 'En ligne');
      card('srv-lyon-1').should('have.attr', 'aria-pressed', 'false').find('.health').should('have.class', 'offline').and('have.text', 'Hors ligne');
    });

    it("détaille les mesures de l'instance sélectionnée", () => {
      cy.get('.instance-detail h3').should('have.text', 'Paris #1');
      cy.get('.instance-detail .monitor-warning').should('not.exist');
      metric('Connexions WebSocket').should('have.text', '12');
      metric('Joueurs dans les salons').should('have.text', '8');
      metric('RTT moyen').should('have.text', '42 ms');
      metric('CPU processus').should('have.text', '23,5 %');
      metric('Mémoire RSS').should('have.text', '100 Mio');
      metric('Trafic entrant').should('have.text', '20 Kio/s');
      metric('Temps de fonctionnement').should('have.text', '60 min');

      cy.get('.instance-detail .room-list article').should('have.length', 2);
      cy.get('.instance-detail .room-list').should('contain.text', 'Salon des canards').and('contain.text', '6/10 joueurs');
      // Un salon sans nom est affiché avec son identifiant.
      cy.get('.instance-detail .room-list').should('contain.text', 'room-b');
      cy.get('.instance-detail .monitor-chart svg .chart-line').should('have.attr', 'd').and('match', /^M/);
    });

    it('sélectionne une autre instance et signale ses valeurs périmées', () => {
      card('srv-lyon-1').click();

      card('srv-lyon-1').should('have.attr', 'aria-pressed', 'true');
      card('srv-paris-1').should('have.attr', 'aria-pressed', 'false');
      cy.get('.instance-detail h3').should('have.text', 'Lyon #1');
      cy.get('.instance-detail .monitor-warning').should('contain.text', 'ne représentent plus l’état actuel');
      metric('RTT moyen').should('have.text', '—');
      cy.get('.instance-detail .room-list').should('contain.text', 'Aucun salon signalé.');
      cy.get('.instance-detail .monitor-placeholder').should('contain.text', 'En attente de deux mesures de latence');
      cy.get('.instance-detail').should('contain.text', 'Cette instance ne transmet pas encore de métriques.');
    });
  });

  it("indique qu'aucune instance n'est enregistrée", () => {
    cy.visitAdmin({ instances: { body: { instances: [], generatedAt: '2026-12-12T10:00:00.000Z', truncated: false } } });
    cy.get('.instance-list').should('contain.text', 'Aucune instance enregistrée.');
    cy.get('.monitor-summary').should('have.text', '0 instance(s) en ligne · 0 connexion(s) · 0 salon(s) signalé(s)');
    cy.get('.instance-detail').should('contain.text', 'Sélectionnez une instance');
  });

  it("précise quand l'affichage est limité aux 100 dernières instances", () => {
    cy.fixture('admin/instances.json').then((data) => {
      cy.visitAdmin({ instances: { body: { ...data, truncated: true } } });
    });
    cy.get('.monitor-status').should('contain.text', 'affichage limité aux 100 dernières instances');
  });

  it('affiche un message si la supervision est indisponible dès le chargement', () => {
    cy.visitAdmin({ instances: { statusCode: 503, body: { success: false } } });
    cy.get('.monitor-status').should('contain.text', 'Supervision indisponible.');
    cy.get('.instance-list').should('contain.text', 'Aucune instance enregistrée.');
  });

  it('se rafraîchit toutes les 8 secondes et marque les données comme périmées en cas de panne', () => {
    cy.clock(Date.now(), ['setTimeout', 'clearTimeout']);
    cy.visitAdmin();
    cy.wait('@adminInstances');
    card('srv-paris-1').find('.health').should('have.text', 'En ligne');

    cy.mockApi('GET', '/admin/instances', { statusCode: 503, body: { success: false } }, 'adminInstancesDown');
    cy.tick(8000);

    cy.wait('@adminInstancesDown');
    cy.get('.monitor-status').should('contain.text', 'Supervision indisponible. Les dernières valeurs sont périmées');
    card('srv-paris-1').find('.health').should('have.class', 'stale').and('have.text', 'Signal retardé');
    card('srv-lyon-1').find('.health').should('have.text', 'Signal retardé');
  });
});
