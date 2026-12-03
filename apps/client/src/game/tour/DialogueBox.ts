import type { ActiveDialogueState } from './DialogueManager.js';

export interface DialogueBoxCallbacks {
    onAdvance: () => void;
    onSelectChoice: (index: number) => void;
    onClose: () => void;
}

export function renderDialogueBoxTemplate(): string {
    return `
    <div id="tour-dialogue-box" class="tour-dialogue-box" hidden role="dialog" aria-live="polite">
      <div id="tour-dialogue-media" class="tour-dialogue-media" hidden>
        <img id="tour-dialogue-img" alt="" />
      </div>
      <div class="tour-dialogue-panel">
        <div class="tour-dialogue-header">
          <span id="tour-dialogue-speaker" class="tour-dialogue-speaker"></span>
          <span id="tour-dialogue-hint" class="tour-dialogue-hint">[Espace] Continuer</span>
        </div>
        <p id="tour-dialogue-text" class="tour-dialogue-text"></p>
        <div id="tour-dialogue-choices" class="tour-dialogue-choices" hidden></div>
      </div>
    </div>
  `;
}

export class DialogueBox {
    private selectedChoiceIndex = -1;;
    private currentState: ActiveDialogueState | null = null;
    private abortController: AbortController | null = null;

    constructor(private readonly callbacks: DialogueBoxCallbacks) { }

    public bind(): void {
        this.destroy();
        const ac = new AbortController();
        this.abortController = ac;
        const { signal } = ac;

        document.getElementById('tour-dialogue-box')?.addEventListener(
            'click',
            (e) => {
                const target = e.target as HTMLElement | null;
                const btn = target?.closest<HTMLButtonElement>('[data-choice-index]');
                if (btn) {
                    const idx = Number(btn.dataset.choiceIndex);
                    if (Number.isFinite(idx)) this.callbacks.onSelectChoice(idx);
                    return;
                }
                if (this.currentState && this.currentState.availableChoices.length === 0) {
                    this.callbacks.onAdvance();
                }
            },
            { signal }
        );

        // Survol à la souris : seulement après un vrai mouvement de souris. Sinon, le bouton qui
        // apparaît sous un curseur immobile semblait déjà choisi à l'ouverture du dialogue.
        document.getElementById('tour-dialogue-choices')?.addEventListener(
            'mousemove',
            (e) => {
                const choices = e.currentTarget as HTMLElement;
                choices.classList.add('is-pointer-active');
                const btn = (e.target as HTMLElement | null)?.closest<HTMLButtonElement>('[data-choice-index]');
                const idx = Number(btn?.dataset.choiceIndex);
                if (btn && Number.isFinite(idx) && idx !== this.selectedChoiceIndex) {
                    this.selectedChoiceIndex = idx;
                    this.syncSelection(choices);
                }
            },
            { signal }
        );
    }

    public render(state: ActiveDialogueState | null): void {
        this.currentState = state;
        this.selectedChoiceIndex = -1;

        const root = document.getElementById('tour-dialogue-box');
        const speakerEl = document.getElementById('tour-dialogue-speaker');
        const textEl = document.getElementById('tour-dialogue-text');
        const hintEl = document.getElementById('tour-dialogue-hint');
        const choicesEl = document.getElementById('tour-dialogue-choices');
        const mediaEl = document.getElementById('tour-dialogue-media');
        const imgEl = document.getElementById('tour-dialogue-img') as HTMLImageElement | null;

        if (!root) return;
        if (!state) {
            root.hidden = true;
            return;
        }

        root.hidden = false;
        if (speakerEl) speakerEl.textContent = state.node.speaker;
        if (textEl) textEl.textContent = state.node.text;

        if (mediaEl && imgEl) {
            const url = state.node.imageUrl?.trim();
            if (url) {
                imgEl.src = url;
                imgEl.alt = state.node.speaker;
                mediaEl.hidden = false;
            } else {
                imgEl.removeAttribute('src');
                mediaEl.hidden = true;
            }
        }

        const hasChoices = state.availableChoices.length > 0;
        if (hintEl) {
            hintEl.textContent = hasChoices
                ? '[↑/↓] Choisir · [Espace] Valider'
                : '[Espace] Continuer';
        }

        if (choicesEl) {
            if (!hasChoices) {
                choicesEl.hidden = true;
                choicesEl.innerHTML = '';
            } else {
                choicesEl.hidden = false;
                choicesEl.innerHTML = '';
                // Aucune réponse présélectionnée : ni au clavier, ni sous le curseur de la souris
                choicesEl.classList.remove('is-pointer-active');
                state.availableChoices.forEach((choice, idx) => {
                    const btn = document.createElement('button');
                    btn.type = 'button';
                    btn.className = `tour-dialogue-choice`;
                    btn.dataset.choiceIndex = String(idx);
                    btn.textContent = choice.label;
                    choicesEl.appendChild(btn);
                });
            }
        }
    }

    /** Retourne true si la touche a été consommée par la boîte de dialogue. */
    public handleKeyDown(e: KeyboardEvent): boolean {
        if (!this.currentState) return false;

        const lower = e.key.toLowerCase();
        const choicesCount = this.currentState.availableChoices.length;

        if (e.key === 'Escape') {
            e.preventDefault();
            this.callbacks.onClose();
            return true;
        }

        if (choicesCount > 0) {
            if (e.key === 'ArrowUp' || lower === 'z' || lower === 'w') {
                e.preventDefault();
                this.moveSelection(-1, choicesCount);
                return true;
            }
            if (e.key === 'ArrowDown' || lower === 's') {
                e.preventDefault();
                this.moveSelection(1, choicesCount);
                return true;
            }
            if (e.key === ' ' || e.key === 'Enter' || lower === 'e') {
                e.preventDefault();
                if (this.selectedChoiceIndex >= 0) {
                    this.callbacks.onSelectChoice(this.selectedChoiceIndex);
                }
                return true;
            }
            return true;
        }

        if (e.key === ' ' || e.key === 'Enter' || lower === 'e') {
            e.preventDefault();
            this.callbacks.onAdvance();
            return true;
        }

        return true;
    }

    private moveSelection(delta: number, count: number): void {
        if (this.selectedChoiceIndex < 0) {
            this.selectedChoiceIndex = delta > 0 ? 0 : count - 1;
        } else {
            this.selectedChoiceIndex = (this.selectedChoiceIndex + delta + count) % count; //M
        }
        const choices = document.getElementById('tour-dialogue-choices');
        // Au clavier, le survol de la souris ne doit plus mettre un autre bouton en avant
        choices?.classList.remove('is-pointer-active');
        if (choices) this.syncSelection(choices);
    }

    private syncSelection(choices: HTMLElement): void {
        choices.querySelectorAll<HTMLButtonElement>('.tour-dialogue-choice').forEach((btn, idx) => {
            btn.classList.toggle('is-selected', idx === this.selectedChoiceIndex);
        });
    }

    public destroy(): void {
        this.abortController?.abort();
        this.abortController = null;
        this.currentState = null;
        const root = document.getElementById('tour-dialogue-box');
        if (root) root.hidden = true;
    }
}