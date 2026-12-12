function buildOverview() {
  const now = new Date().toISOString();
  return {
    success: true,
    friends: [
      { relationshipId: 10, userId: 2, username: 'OnlineDuck', lastConnection: now },
      { relationshipId: 11, userId: 3, username: 'SleepyDuck', lastConnection: '2026-01-01T00:00:00.000Z' },
    ],
    incomingRequests: [{ relationshipId: 20, userId: 4, username: 'NewFriend', direction: 'INCOMING' }],
    outgoingRequests: [{ relationshipId: 30, userId: 5, username: 'WaitingDuck', direction: 'OUTGOING' }],
    blockedUsers: [{ relationshipId: 40, userId: 6, username: 'Troll', lastConnection: null }],
  };
}

const EMPTY_OVERVIEW = {
  success: true,
  friends: [],
  incomingRequests: [],
  outgoingRequests: [],
  blockedUsers: [],
};

function openFriends(): void {
  cy.openFromMainMenu('friends');
  cy.shouldBeOnView('view-friends');
}

const rowOf = (listSelector: string, username: string) =>
  cy.get(listSelector).contains('.player-name', username).closest('.friends-flat-row');

describe('Amis', () => {
  describe('En invité', () => {
    beforeEach(() => {
      cy.visitAsGuest();
      openFriends();
    });

    it('verrouille la liste et invite à se connecter', () => {
      cy.get('#friends-guest-notice').should('be.visible');
      cy.get('#friends-authenticated-content').should('have.class', 'is-locked').and('have.attr', 'aria-hidden', 'true');
      cy.get('#friends-online-summary').should('have.text', 'MODE INVITÉ');
      cy.get('#friends-items-list').should('contain.text', 'Connexion requise.');
      cy.get('@unmockedApi.all').should('have.length', 0);
    });

    it("ouvre la modale d'authentification", () => {
      cy.get('#btn-friends-open-auth').click();
      cy.shouldBeOnView('view-auth');
    });

    it("n'affiche pas de badge de notification", () => {
      cy.get('#btn-back-main-from-friends').click();
      cy.get('#friends-notif-badge').should('not.be.visible');
    });
  });

  describe('Connecté', () => {
    beforeEach(() => {
      cy.mockApi('GET', '/friends', buildOverview(), 'friends');
      cy.visitAsUser();
    });

    it('affiche le nombre de demandes reçues sur le menu principal', () => {
      cy.get('#friends-notif-badge').should('be.visible').and('have.text', '1');
    });

    it('affiche amis, demandes, demandes envoyées et joueurs bloqués', () => {
      openFriends();

      cy.get('#friends-guest-notice').should('not.be.visible');
      cy.get('#friends-count').should('have.text', '2');
      cy.get('#incoming-requests-count').should('have.text', '1');
      cy.get('#outgoing-requests-count').should('have.text', '1');
      cy.get('#blocked-users-count').should('have.text', '1');
      cy.get('#friends-online-summary').should('have.text', '1 EN LIGNE / 2 AMIS');
      cy.get('#incoming-requests-banner').should('have.class', 'has-requests');

      rowOf('#friends-items-list', 'OnlineDuck')
        .should('have.class', 'is-online')
        .and('contain.text', 'EN LIGNE · DISPONIBLE')
        .find('[data-friend-action="join"]')
        .should('exist');
      rowOf('#friends-items-list', 'SleepyDuck')
        .should('have.class', 'is-offline')
        .and('contain.text', 'HORS LIGNE')
        .find('[data-friend-action="join"]')
        .should('not.exist');

      cy.get('#outgoing-requests-section').should('be.visible').and('contain.text', 'WaitingDuck (en attente)');
      cy.get('#blocked-users-section').should('be.visible').and('contain.text', 'Troll');
    });

    it('affiche des listes vides', () => {
      cy.mockApi('GET', '/friends', EMPTY_OVERVIEW, 'friends');
      openFriends();

      cy.get('#friends-items-list').should('contain.text', 'Votre roster social est vide');
      cy.get('#requests-items-list').should('contain.text', 'Aucune demande d’ami en attente.');
      cy.get('#outgoing-requests-section').should('not.be.visible');
      cy.get('#blocked-users-section').should('not.be.visible');
    });

    it("envoie une demande d'ami", () => {
      cy.mockApi('POST', '/friends/request', { success: true, message: 'Demande envoyée à Bob_42.' }, 'sendRequest');
      openFriends();

      cy.get('#input-add-friend').type('Bob_42');
      cy.get('#btn-add-friend').click();

      cy.wait('@sendRequest').its('request.body').should('deep.equal', { username: 'Bob_42' });
      cy.get('#add-friend-alert').should('have.class', 'success').and('contain.text', 'Demande envoyée à Bob_42.');
      cy.get('#input-add-friend').should('have.value', '');
    });

    it('refuse un pseudo invalide sans appeler le serveur', () => {
      cy.mockApi('POST', '/friends/request', { success: true, message: 'ne doit pas être appelé' }, 'sendRequest');
      openFriends();

      cy.get('#input-add-friend').type('a!');
      cy.get('#btn-add-friend').click();

      cy.get('#add-friend-alert').should('have.class', 'error').and('contain.text', 'Pseudo invalide');
      cy.get('@sendRequest.all').should('have.length', 0);
    });

    it("affiche l'erreur si le joueur n'existe pas", () => {
      cy.mockApi(
        'POST',
        '/friends/request',
        { statusCode: 404, body: { success: false, message: 'Joueur introuvable.' } },
        'sendRequest'
      );
      openFriends();

      cy.get('#input-add-friend').type('Fantome');
      cy.get('#btn-add-friend').click();

      cy.wait('@sendRequest');
      cy.get('#add-friend-alert').should('have.class', 'error').and('contain.text', 'Joueur introuvable.');
    });

    it('accepte une demande reçue', () => {
      cy.mockApi('POST', '/friends/20/accept', { success: true, message: 'NewFriend est maintenant votre ami.' }, 'accept');
      openFriends();

      rowOf('#requests-items-list', 'NewFriend').find('[data-friend-action="accept"]').click();

      cy.wait('@accept');
      cy.get('#friends-alert').should('have.class', 'success').and('contain.text', 'NewFriend est maintenant votre ami.');
    });

    it('refuse une demande reçue', () => {
      cy.mockApi('POST', '/friends/20/reject', { success: true, message: 'Demande refusée.' }, 'reject');
      openFriends();

      rowOf('#requests-items-list', 'NewFriend').find('[data-friend-action="reject"]').click();

      cy.wait('@reject');
      cy.get('#friends-alert').should('contain.text', 'Demande refusée.');
    });

    it('annule une demande envoyée', () => {
      cy.mockApi('POST', '/friends/30/reject', { success: true, message: 'Demande annulée.' }, 'cancel');
      openFriends();

      rowOf('#outgoing-requests-list', 'WaitingDuck (en attente)').find('[data-friend-action="reject"]').click();

      cy.wait('@cancel');
      cy.get('#friends-alert').should('contain.text', 'Demande annulée.');
    });

    it('retire un ami et recharge la liste', () => {
      cy.mockApi('DELETE', '/friends/11', { success: true, message: 'Ami retiré.' }, 'remove');
      openFriends();
      cy.wait('@friends');

      cy.mockApi('GET', '/friends', { ...buildOverview(), friends: buildOverview().friends.slice(0, 1) }, 'friendsAfter');
      rowOf('#friends-items-list', 'SleepyDuck').find('[data-friend-action="remove"]').click();

      cy.wait('@remove');
      cy.wait('@friendsAfter');
      cy.get('#friends-alert').should('contain.text', 'Ami retiré.');
      cy.get('#friends-count').should('have.text', '1');
      cy.get('#friends-items-list').should('not.contain.text', 'SleepyDuck');
    });

    it('bloque un ami', () => {
      cy.mockApi('POST', '/friends/block', { success: true, message: 'OnlineDuck a été bloqué.' }, 'block');
      openFriends();

      rowOf('#friends-items-list', 'OnlineDuck').find('[data-friend-action="block"]').click();

      cy.wait('@block').its('request.body').should('deep.equal', { username: 'OnlineDuck' });
      cy.get('#friends-alert').should('contain.text', 'OnlineDuck a été bloqué.');
    });

    it('débloque un joueur', () => {
      cy.mockApi('DELETE', '/friends/40', { success: true, message: 'Troll a été débloqué.' }, 'unblock');
      openFriends();

      cy.get('#blocked-users-list [data-friend-action="unblock"]').click();

      cy.wait('@unblock');
      cy.get('#friends-alert').should('contain.text', 'Troll a été débloqué.');
    });

    it("affiche l'erreur si la liste ne peut pas être chargée", () => {
      cy.mockApi('GET', '/friends', { statusCode: 500, body: { success: false, message: 'Service amis indisponible.' } });
      openFriends();
      cy.get('#friends-alert').should('have.class', 'error').and('contain.text', 'Service amis indisponible.');
    });
  });
});
