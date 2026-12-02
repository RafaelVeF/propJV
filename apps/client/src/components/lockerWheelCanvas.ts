export interface LockerRadialWheelOptions<T> {
  canvas: HTMLCanvasElement;
  slotCount: number;
  accentColor: string;
  accentSoftBg: string;
  idleTitle: string;
  idleSubtitle: string;
  getSlots: () => (T | null)[];
  getSelectedSlotIndex: () => number | null;
  getItemLabel: (item: T) => string;
  getItemSubLabel?: (item: T) => string;
  drawItemVisual: (ctx: CanvasRenderingContext2D, item: T, cx: number, cy: number, size: number) => void;
  onSelectSlot: (slotIndex: number) => void;
  onClearSlot: (slotIndex: number) => void;
  onDropItem?: (slotIndex: number, payload: string) => void;
}

interface ClearButtonPos {
  slotIndex: number;
  x: number;
  y: number;
  radius: number;
}

/**
 * Roue radiale interactive du Casier, calquée sur le rendu Canvas de la roue in-game (`RadialMenu`).
 */
export class LockerRadialWheel<T> {
  private readonly opts: LockerRadialWheelOptions<T>;
  private hoveredSlotIndex: number | null = null;
  private hoveredClearBtn = false;
  private dragOverSlotIndex: number | null = null;
  private clearBtnPositions: ClearButtonPos[] = [];
  private rafId: number | null = null;
  private destroyed = false;

  private readonly outerRadius = 152;
  private readonly innerRadius = 52;

  constructor(options: LockerRadialWheelOptions<T>) {
    this.opts = options;
    this.bindEvents();
    this.scheduleRender();
  }

  private getMetrics() {
    const w = this.opts.canvas.width;
    const h = this.opts.canvas.height;
    return { cx: w / 2, cy: h / 2, stepAngle: (Math.PI * 2) / this.opts.slotCount };
  }

  private getStartOffset(stepAngle: number): number {
    return -Math.PI / 2 - stepAngle / 2;
  }

  private getCanvasCoords(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.opts.canvas.getBoundingClientRect();
    const scaleX = this.opts.canvas.width / (rect.width || 1);
    const scaleY = this.opts.canvas.height / (rect.height || 1);
    return {
      x: (clientX - rect.left) * scaleX,
      y: (clientY - rect.top) * scaleY
    };
  }

  private hitTestClearButton(x: number, y: number): number | null {
    for (const btn of this.clearBtnPositions) {
      if (Math.hypot(x - btn.x, y - btn.y) <= btn.radius + 3) {
        return btn.slotIndex;
      }
    }
    return null;
  }

  private hitTestSlice(x: number, y: number): number | null {
    const { cx, cy, stepAngle } = this.getMetrics();
    const dx = x - cx;
    const dy = y - cy;
    const dist = Math.hypot(dx, dy);
    if (dist < this.innerRadius || dist > this.outerRadius + 14) return null;

    let angle = Math.atan2(dy, dx) - this.getStartOffset(stepAngle);
    while (angle < 0) angle += Math.PI * 2;
    while (angle >= Math.PI * 2) angle -= Math.PI * 2;
    return Math.floor(angle / stepAngle) % this.opts.slotCount;
  }

  private readonly onMouseMove = (e: MouseEvent) => {
    const { x, y } = this.getCanvasCoords(e.clientX, e.clientY);
    const clearIdx = this.hitTestClearButton(x, y);
    const sliceIdx = clearIdx !== null ? clearIdx : this.hitTestSlice(x, y);
    this.hoveredClearBtn = clearIdx !== null;
    this.hoveredSlotIndex = sliceIdx;
    this.opts.canvas.style.cursor = sliceIdx !== null ? 'pointer' : 'default';
    this.render();
  };

  private readonly onMouseLeave = () => {
    this.hoveredSlotIndex = null;
    this.hoveredClearBtn = false;
    this.opts.canvas.style.cursor = 'default';
    this.render();
  };

  private readonly onClick = (e: MouseEvent) => {
    const { x, y } = this.getCanvasCoords(e.clientX, e.clientY);
    const clearIdx = this.hitTestClearButton(x, y);
    if (clearIdx !== null) {
      this.opts.onClearSlot(clearIdx);
      return;
    }
    const sliceIdx = this.hitTestSlice(x, y);
    if (sliceIdx !== null) {
      this.opts.onSelectSlot(sliceIdx);
    }
  };

  private readonly onContextMenu = (e: MouseEvent) => {
    e.preventDefault();
    const { x, y } = this.getCanvasCoords(e.clientX, e.clientY);
    const sliceIdx = this.hitTestSlice(x, y);
    if (sliceIdx !== null && this.opts.getSlots()[sliceIdx]) {
      this.opts.onClearSlot(sliceIdx);
    }
  };

  private readonly onDragOver = (e: DragEvent) => {
    if (!this.opts.onDropItem) return;
    const { x, y } = this.getCanvasCoords(e.clientX, e.clientY);
    const sliceIdx = this.hitTestSlice(x, y);
    if (sliceIdx !== null) {
      e.preventDefault();
      if (e.dataTransfer) e.dataTransfer.dropEffect = 'move';
      if (this.dragOverSlotIndex !== sliceIdx) {
        this.dragOverSlotIndex = sliceIdx;
        this.render();
      }
    } else if (this.dragOverSlotIndex !== null) {
      this.dragOverSlotIndex = null;
      this.render();
    }
  };

  private readonly onDragLeave = () => {
    if (this.dragOverSlotIndex !== null) {
      this.dragOverSlotIndex = null;
      this.render();
    }
  };

  private readonly onDrop = (e: DragEvent) => {
    e.preventDefault();
    const { x, y } = this.getCanvasCoords(e.clientX, e.clientY);
    const sliceIdx = this.hitTestSlice(x, y) ?? this.dragOverSlotIndex;
    this.dragOverSlotIndex = null;
    const payload = e.dataTransfer?.getData('text/plain');
    if (sliceIdx !== null && payload && this.opts.onDropItem) {
      this.opts.onDropItem(sliceIdx, payload);
    }
    this.render();
  };

  private bindEvents(): void {
    const c = this.opts.canvas;
    c.addEventListener('mousemove', this.onMouseMove);
    c.addEventListener('mouseleave', this.onMouseLeave);
    c.addEventListener('click', this.onClick);
    c.addEventListener('contextmenu', this.onContextMenu);
    c.addEventListener('dragover', this.onDragOver);
    c.addEventListener('dragleave', this.onDragLeave);
    c.addEventListener('drop', this.onDrop);
  }

  public destroy(): void {
    this.destroyed = true;
    if (this.rafId !== null) {
      cancelAnimationFrame(this.rafId);
      this.rafId = null;
    }
    const c = this.opts.canvas;
    c.removeEventListener('mousemove', this.onMouseMove);
    c.removeEventListener('mouseleave', this.onMouseLeave);
    c.removeEventListener('click', this.onClick);
    c.removeEventListener('contextmenu', this.onContextMenu);
    c.removeEventListener('dragover', this.onDragOver);
    c.removeEventListener('dragleave', this.onDragLeave);
    c.removeEventListener('drop', this.onDrop);
  }

  public scheduleRender(): void {
    if (this.destroyed || this.rafId !== null) return;
    this.rafId = requestAnimationFrame(() => {
      this.rafId = null;
      if (!this.destroyed) this.render();
    });
  }

  public render(): void {
    const ctx = this.opts.canvas.getContext('2d');
    if (!ctx) return;

    const w = this.opts.canvas.width;
    const h = this.opts.canvas.height;
    const { cx, cy, stepAngle } = this.getMetrics();
    const startOffset = this.getStartOffset(stepAngle);
    const slots = this.opts.getSlots();
    const selectedIdx = this.opts.getSelectedSlotIndex();

    this.clearBtnPositions = [];
    ctx.clearRect(0, 0, w, h);

    // Aura circulaire douce en arrière-plan (style menu radial in-game)
    ctx.save();
    ctx.beginPath();
    ctx.arc(cx, cy, this.outerRadius + 8, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(2, 6, 23, 0.45)';
    ctx.fill();

    // Dessin des quartiers (slices)
    for (let i = 0; i < this.opts.slotCount; i++) {
      const a0 = startOffset + i * stepAngle;
      const a1 = a0 + stepAngle;
      const midA = (a0 + a1) / 2;
      const item = slots[i] ?? null;

      const isHovered = this.hoveredSlotIndex === i;
      const isSelected = selectedIdx === i;
      const isDragOver = this.dragOverSlotIndex === i;
      const elevate = isHovered || isDragOver ? 6 : isSelected ? 4 : 0;
      const offX = Math.cos(midA) * elevate;
      const offY = Math.sin(midA) * elevate;

      ctx.save();
      ctx.translate(offX, offY);

      ctx.beginPath();
      ctx.arc(cx, cy, this.outerRadius, a0, a1);
      ctx.arc(cx, cy, this.innerRadius, a1, a0, true);
      ctx.closePath();

      if (isDragOver) {
        ctx.fillStyle = 'rgba(56, 189, 248, 0.32)';
      } else if (isHovered || isSelected) {
        ctx.fillStyle = this.opts.accentSoftBg;
      } else {
        ctx.fillStyle = item ? 'rgba(15, 23, 42, 0.88)' : 'rgba(15, 23, 42, 0.62)';
      }
      ctx.fill();

      ctx.lineWidth = isSelected || isHovered || isDragOver ? 2.2 : 1.4;
      ctx.strokeStyle = isSelected
        ? '#fbbf24'
        : isDragOver
          ? '#38bdf8'
          : isHovered
            ? this.opts.accentColor
            : 'rgba(255, 255, 255, 0.16)';
      ctx.stroke();

      const midR = (this.innerRadius + this.outerRadius) / 2;
      const iconX = cx + Math.cos(midA) * midR;
      const iconY = cy + Math.sin(midA) * midR;

      // Badge numéro du slot près de l'anneau intérieur
      const badgeR = this.innerRadius + 13;
      const bx = cx + Math.cos(midA) * badgeR;
      const by = cy + Math.sin(midA) * badgeR;
      ctx.fillStyle = isSelected ? '#fbbf24' : 'rgba(148, 163, 184, 0.85)';
      ctx.font = 'bold 10px Inter, system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(`#${i + 1}`, bx, by);

      if (item) {
        this.opts.drawItemVisual(ctx, item, iconX, iconY - 6, 42);

        const rawLabel = this.opts.getItemLabel(item);
        const shortLabel = rawLabel.length > 11 ? `${rawLabel.slice(0, 10)}…` : rawLabel;
        ctx.font = isHovered || isSelected ? 'bold 11px Inter, system-ui, sans-serif' : '600 10px Inter, system-ui, sans-serif';
        ctx.fillStyle = isHovered || isSelected ? '#ffffff' : '#cbd5e1';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'top';
        ctx.fillText(shortLabel, iconX, iconY + 18);

        // Bouton retirer (✕) affiché au bord externe quand le quartier est survolé ou sélectionné
        if (isHovered || isSelected) {
          const btnR = this.outerRadius - 12;
          const remAngle = midA + stepAngle * 0.24;
          const remX = cx + Math.cos(remAngle) * btnR;
          const remY = cy + Math.sin(remAngle) * btnR;
          const isHotClear = this.hoveredClearBtn && isHovered;

          ctx.beginPath();
          ctx.arc(remX, remY, 10, 0, Math.PI * 2);
          ctx.fillStyle = isHotClear ? '#ef4444' : 'rgba(239, 68, 68, 0.82)';
          ctx.fill();
          ctx.lineWidth = 1.4;
          ctx.strokeStyle = '#ffffff';
          ctx.stroke();

          ctx.fillStyle = '#ffffff';
          ctx.font = 'bold 11px Inter, system-ui, sans-serif';
          ctx.textAlign = 'center';
          ctx.textBaseline = 'middle';
          ctx.fillText('✕', remX, remY + 0.5);

          this.clearBtnPositions.push({
            slotIndex: i,
            x: remX + offX,
            y: remY + offY,
            radius: 10
          });
        }
      } else {
        ctx.save();
        ctx.beginPath();
        ctx.arc(iconX, iconY, 15, 0, Math.PI * 2);
        ctx.strokeStyle = isSelected || isDragOver ? '#fbbf24' : 'rgba(255, 255, 255, 0.22)';
        ctx.lineWidth = 1.5;
        ctx.setLineDash([4, 4]);
        ctx.stroke();
        ctx.restore();

        ctx.fillStyle = isSelected || isDragOver ? '#fbbf24' : 'rgba(148, 163, 184, 0.7)';
        ctx.font = 'bold 14px Inter, system-ui, sans-serif';
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        ctx.fillText('+', iconX, iconY + 0.5);
      }

      ctx.restore();
    }

    // Hub central (style RadialMenu in-game)
    const activeIdx = this.hoveredSlotIndex ?? selectedIdx;
    const activeItem = activeIdx !== null ? (slots[activeIdx] ?? null) : null;

    ctx.beginPath();
    ctx.arc(cx, cy, this.innerRadius - 3, 0, Math.PI * 2);
    ctx.fillStyle = 'rgba(10, 14, 24, 0.94)';
    ctx.fill();
    ctx.lineWidth = 2;
    ctx.strokeStyle = activeIdx !== null ? this.opts.accentColor : 'rgba(255, 255, 255, 0.25)';
    ctx.stroke();

    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';

    if (activeItem) {
      const title = this.opts.getItemLabel(activeItem);
      ctx.font = 'bold 11px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#ffffff';
      const displayTitle = title.length > 14 ? `${title.slice(0, 13)}…` : title;
      ctx.fillText(displayTitle.toUpperCase(), cx, cy - 8);

      const sub = this.opts.getItemSubLabel?.(activeItem) ?? 'Clic droit : retirer';
      ctx.font = '600 9px Inter, system-ui, sans-serif';
      ctx.fillStyle = this.opts.accentColor;
      ctx.fillText(sub, cx, cy + 10);
    } else if (activeIdx !== null) {
      ctx.font = 'bold 11px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#fbbf24';
      ctx.fillText(`SLOT #${activeIdx + 1}`, cx, cy - 7);
      ctx.font = '600 9px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText('Emplacement vide', cx, cy + 9);
    } else {
      ctx.font = 'bold 11px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(this.opts.idleTitle, cx, cy - 7);
      ctx.font = '600 9px Inter, system-ui, sans-serif';
      ctx.fillStyle = '#94a3b8';
      ctx.fillText(this.opts.idleSubtitle, cx, cy + 9);
    }

    ctx.restore();
  }
}
