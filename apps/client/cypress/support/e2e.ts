import './commands';

beforeEach(() => {
  // Filet de sécurité : toute route API non mockée explicitement répond 503,
  // les tests ne touchent jamais la vraie base de données.
  cy.intercept(`${Cypress.expose('apiUrl')}/api/**`, {
    statusCode: 503,
    body: { success: false, message: 'API non mockée dans ce test.' },
  }).as('unmockedApi');

  // Catalogue public des palettes (chargé par le jeu, la boutique et le casier, même en invité).
  cy.intercept('GET', `${Cypress.expose('apiUrl')}/api/palettes`, { fixture: 'palettes.json' }).as('palettes');

  // Polices Google : inutiles pour les tests et source de lenteur en CI.
  cy.intercept('https://fonts.googleapis.com/**', { statusCode: 200, body: '' });
  cy.intercept('https://fonts.gstatic.com/**', { statusCode: 200, body: '' });
});

// Les aperçus audio (taunts, musique) ne doivent pas échouer à cause des règles d'autoplay du navigateur de test.
Cypress.on('window:before:load', (win) => {
  win.HTMLMediaElement.prototype.play = function play() {
    return Promise.resolve();
  };
});
