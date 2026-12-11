import './commands';

beforeEach(() => {
  // Filet de sécurité : toute route API non mockée explicitement répond 503,
  // les tests ne touchent jamais la vraie base de données.
  cy.intercept(`${Cypress.expose('apiUrl')}/api/**`, {
    statusCode: 503,
    body: { success: false, message: 'API non mockée dans ce test.' },
  }).as('unmockedApi');

  // Polices Google : inutiles pour les tests et source de lenteur en CI.
  cy.intercept('https://fonts.googleapis.com/**', { statusCode: 200, body: '' });
  cy.intercept('https://fonts.gstatic.com/**', { statusCode: 200, body: '' });
});
