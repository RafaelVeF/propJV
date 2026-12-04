import {
  type ChatMessagePayload,
  PlayerRole
} from '@prop-hunt/shared';

export interface LobbyChatManagerOptions {
  onSendMessage: (text: string) => void;
  getLocalPlayerId: () => string | null;
}

export class LobbyChatManager {
  private messages: ChatMessagePayload[] = [];
  private root: HTMLElement | null = null;
  private messagesList: HTMLElement | null = null;
  private inputEl: HTMLInputElement | null = null;

  constructor(private readonly options: LobbyChatManagerOptions) {}

  public mount(parentEl: HTMLElement): void {
    this.destroy();

    this.root = document.createElement('section');
    this.root.id = 'lobby-chat';
    this.root.className = 'lobby-chat-root';
    this.root.innerHTML = `
      <header class="lobby-chat-header">
        <span class="lobby-chat-title">CHAT DU SALON</span>
      </header>
      <div class="lobby-chat-messages" id="lobby-chat-messages"></div>
      <div class="lobby-chat-input-wrapper">
        <input
          type="text"
          id="lobby-chat-input"
          class="lobby-chat-input"
          placeholder="Écrire un message..."
          maxlength="200"
          autocomplete="off"
        />
        <button id="lobby-chat-send" class="lobby-chat-send" type="button" title="Envoyer">ENVOYER</button>
      </div>
    `;

    parentEl.appendChild(this.root);
    this.messagesList = this.root.querySelector('#lobby-chat-messages');
    this.inputEl = this.root.querySelector('#lobby-chat-input');

    this.root.querySelector('#lobby-chat-send')?.addEventListener('click', (event) => {
      event.stopPropagation();
      this.submitMessage();
    });

    this.inputEl?.addEventListener('keydown', (event) => {
      event.stopPropagation();
      if (event.key === 'Enter') {
        event.preventDefault();
        this.submitMessage();
      }
    });

    this.renderMessages();
  }

  public destroy(): void {
    this.root?.remove();
    this.root = null;
    this.messagesList = null;
    this.inputEl = null;
  }

  public clearMessages(): void {
    this.messages = [];
    this.renderMessages();
  }

  public close(): void {
    this.inputEl?.blur();
  }

  public addMessage(message: ChatMessagePayload): void {
    this.messages.push(message);
    if (this.messages.length > 100) this.messages.shift();
    this.renderMessages();
  }

  private submitMessage(): void {
    if (!this.inputEl) return;
    const text = this.inputEl.value.trim();
    if (!text) return;
    this.options.onSendMessage(text);
    this.inputEl.value = '';
  }

  private renderMessages(): void {
    if (!this.messagesList) return;
    const localId = this.options.getLocalPlayerId();

    this.messagesList.innerHTML = this.messages.map((message) => {
      if (message.isSystem) {
        return `<div class="lobby-chat-msg lobby-chat-msg-system">${this.escapeHtml(message.text)}</div>`;
      }

      const isSelf = localId !== null && message.senderId === localId;
      const roleClass = isSelf
        ? 'lobby-chat-sender-self'
        : message.senderRole === PlayerRole.HUNTER
          ? 'lobby-chat-sender-hunter'
          : message.senderRole === PlayerRole.PROP
            ? 'lobby-chat-sender-prop'
            : 'lobby-chat-sender-default';

      return `
        <div class="lobby-chat-msg">
          <span class="lobby-chat-sender ${roleClass}">${this.escapeHtml(message.senderName)}</span>
          <span class="lobby-chat-separator">:</span>
          <span class="lobby-chat-text">${this.escapeHtml(message.text)}</span>
        </div>
      `;
    }).join('');

    this.messagesList.scrollTop = this.messagesList.scrollHeight;
  }

  private escapeHtml(value: string): string {
    return value
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;')
      .replace(/'/g, '&#039;');
  }
}
