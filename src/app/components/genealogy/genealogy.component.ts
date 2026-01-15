import { Component, OnDestroy, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { FormsModule } from '@angular/forms';
import { Subscription } from 'rxjs';
import { FamilyService } from '../../services/family.service';
import { Person } from '../../models/person';

type NodeUI = {
  id: string;
  person: Person;
  level: number;
  x: number;
  y: number;
};
type LinkUI = { fromId: string; toId: string; x1: number; y1: number; x2: number; y2: number; };

@Component({
  selector: 'genealogy-root',
  standalone: true,
  imports: [CommonModule, FormsModule],
  templateUrl: './genealogy.component.html',
  styleUrl: './genealogy.component.css',
})
export class GenealogyComponent implements OnDestroy {
  people: Person[] = [];
  nodes: NodeUI[] = [];
  links: LinkUI[] = [];
  containerWidth = 1000;
  containerHeight = 600;

  // Auth + editor
  showAuth = false;
  showEditor = false;
  inputCode = '';
  private acceptedCodes: number[] = [];
  todayStr = '';
  // Edit auth + modal
  showEditAuth = false;
  inputEditCode = '';
  showEditModal = false;

  // Editor model
  firstName = '';
  lastName = '';
  gender?: 'M' | 'F';
  adopted = false;
  nicknamesInput = '';
  bio = '';
  birthDate?: string;
  deathDate?: string;
  imageUrl = '';
  motherId?: string;
  fatherId?: string;

  private sub?: Subscription;
  private readonly authStorageKey = 'genealogy_auth_code';

  constructor(private family: FamilyService) {
    this.refreshCodes();
    this.todayStr = this.formatToday();
    this.sub = this.family.people$.subscribe(p => {
      this.people = p;
      this.computeLayout();
    });
  }

  ngOnDestroy(): void {
    this.sub?.unsubscribe();
  }

  // Unlock flow
  openAuth() {
    if (this.isStoredCodeValid()) { this.showEditor = true; return; }
    this.inputCode = '';
    this.refreshCodes();
    this.todayStr = this.formatToday();
    this.showAuth = true;
  }

  openEditAuth() {
    if (this.isStoredCodeValid()) { this.showEditModal = true; return; }
    this.inputEditCode = '';
    this.refreshCodes();
    this.todayStr = this.formatToday();
    this.showEditAuth = true;
  }

  tryUnlock() {
    // Recalcular por si cambió la fecha mientras el modal estaba abierto
    this.refreshCodes();
    const code = Number((this.inputCode || '').trim());
    if (this.isCodeValid(code)) {
      try { localStorage.setItem(this.authStorageKey, String(code)); } catch {}
      this.showAuth = false;
      this.showEditor = true;
    } else {
      // Log de depuración silencioso (no muestra pistas a usuarios)
      try { console.debug('[Codigos validos hoy]', this.acceptedCodes); } catch {}
      this.alertError('Código incorrecto');
    }
  }

  private refreshCodes() {
    const today = new Date();
    this.acceptedCodes = this.generateCodesFor(today);
  }

  tryUnlockEdit() {
    this.refreshCodes();
    const code = Number((this.inputEditCode || '').trim());
    if (this.isCodeValid(code)) {
      try { localStorage.setItem(this.authStorageKey, String(code)); } catch {}
      this.showEditAuth = false;
      this.showEditModal = true;
    } else {
      this.alertError('Código incorrecto');
    }
  }

  private isCodeValid(code: number): boolean {
    return this.acceptedCodes.includes(code);
  }

  private getStoredCode(): number | null {
    try {
      const raw = localStorage.getItem(this.authStorageKey);
      if (!raw) return null;
      const n = Number(raw);
      return Number.isFinite(n) ? n : null;
    } catch { return null; }
  }

  private isStoredCodeValid(): boolean {
    this.refreshCodes();
    const c = this.getStoredCode();
    return c != null && this.isCodeValid(c);
  }

  get authorized(): boolean { return this.isStoredCodeValid(); }

  private ensureAuthorized(open: 'create' | 'edit'): boolean {
    if (this.isStoredCodeValid()) return true;
    this.alertError('Autorización requerida');
    if (open === 'create') this.openAuth(); else this.openEditAuth();
    return false;
  }

  private generateCodesFor(d: Date): number[] {
    // Multiple valid codes derived from current date
    const y = d.getFullYear();
    const m = d.getMonth() + 1;
    const day = d.getDate();
    const ymd = Number(`${y}${m.toString().padStart(2, '0')}${day.toString().padStart(2, '0')}`);

    const sumDigits = (n: number) => n.toString().split('').reduce((a, b) => a + Number(b), 0);
    const digitalRoot = (n: number) => {
      while (n > 9) n = sumDigits(n);
      return n;
    };
    // Compute day-of-year purely aritmético (independiente de zona horaria)
    const dayOfYear = (() => {
      const leap = (y % 4 === 0) && (y % 100 !== 0 || y % 400 === 0);
      const md = [31, leap ? 29 : 28, 31, 30, 31, 30, 31, 31, 30, 31, 30, 31];
      let sum = 0;
      for (let i = 0; i < m - 1; i++) sum += md[i];
      return sum + day; // 1..366
    })();
    const triangular = (n: number) => (n * (n + 1)) / 2;
    const fib = (n: number) => {
      let a = 0, b = 1;
      for (let i = 0; i < n; i++) [a, b] = [b, a + b];
      return a;
    };

    const ymdFull = y * 10000 + m * 100 + day;
    const base = [
      y + m + day,
      (y % 100) * 100 + m + day,
      dayOfYear,
      ymd % 997,
      digitalRoot(ymd),
      triangular(day) + fib(m),
      ymdFull,               // YYYYMMDD
      (y % 100) * 10000 + m * 100 + day // YYMMDD
    ];
    // Obfuscate to avoid obvious relation between codes
    const obf = (c: number) => this.obfuscateCode(c >>> 0, y, m, day);
    const mapped = base.map(obf);
    return Array.from(new Set(mapped));
  }

  private obfuscateCode(c: number, y: number, m: number, d: number): number {
    const ymd = y * 10000 + m * 100 + d;
    const k1 = (ymd % 7919) + 37;       // small prime based key
    const k2 = (ymd % 104729) + 17;     // larger prime based key
    const t1 = (c ^ k1) >>> 0;
    const t2 = Math.imul(t1, 2654435761) >>> 0; // 32-bit mixing
    const t3 = (t2 + k2) % 900000 + 100000;     // 6-digit code
    return t3;
  }

  private formatToday(): string {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${d}/${m}/${y}`;
  }

  @HostListener('window:resize')
  onWindowResize() {
    this.updateViewportMinSize();
  }

  private updateViewportMinSize() {
    try {
      const vw = Math.max(window.innerWidth || 0, document.documentElement?.clientWidth || 0);
      const vh = Math.max(window.innerHeight || 0, document.documentElement?.clientHeight || 0);
      this.containerWidth = Math.max(this.containerWidth, vw);
      this.containerHeight = Math.max(this.containerHeight, vh);
    } catch {
      // noop
    }
  }

  private parseISODate(s?: string): Date | null {
    if (!s) return null;
    const m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
    if (!m) return null;
    const y = Number(m[1]);
    const mo = Number(m[2]);
    const da = Number(m[3]);
    if (!y || mo < 1 || mo > 12 || da < 1 || da > 31) return null;
    return new Date(y, mo - 1, da);
  }

  ageAtDeath(p: Person): number | null {
    const b = this.parseISODate(p.birthDate);
    const d = this.parseISODate(p.deathDate);
    if (!b || !d) return null;
    let age = d.getFullYear() - b.getFullYear();
    const bdMonth = b.getMonth();
    const bdDay = b.getDate();
    if (d.getMonth() < bdMonth || (d.getMonth() === bdMonth && d.getDate() < bdDay)) {
      age--;
    }
    return age >= 0 ? age : null;
  }

  ageCurrent(p: Person): number | null {
    const b = this.parseISODate(p.birthDate);
    if (!b || p.deathDate) return null;
    const now = new Date();
    let age = now.getFullYear() - b.getFullYear();
    const bdMonth = b.getMonth();
    const bdDay = b.getDate();
    if (now.getMonth() < bdMonth || (now.getMonth() === bdMonth && now.getDate() < bdDay)) {
      age--;
    }
    return age >= 0 ? age : null;
  }

  // Editor
  saveNewPerson() {
    if (!this.ensureAuthorized('create')) return;
    if (!this.firstName || !this.gender || !this.motherId || !this.fatherId) {
      this.alertError('Completa: nombre, sexo, madre y padre');
      return;
    }
    if (!this.firstName || !this.gender || !this.motherId || !this.fatherId) {
      this.alertError('Completa: nombre, sexo, madre y padre');
      return;
    }
    const nicknames = this.nicknamesInput
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);

    this.family.addPerson({
      firstName: this.firstName,
      lastName: this.lastName,
      gender: this.gender,
      adopted: this.adopted,
      nicknames,
      bio: this.bio,
      birthDate: this.birthDate,
      deathDate: this.deathDate,
      imageUrl: this.imageUrl,
      motherId: this.motherId,
      fatherId: this.fatherId,
    });

    // Reset form
    this.firstName = '';
    this.lastName = '';
    this.gender = undefined;
    this.adopted = false;
    this.nicknamesInput = '';
    this.bio = '';
    this.birthDate = undefined;
    this.deathDate = undefined;
    this.imageUrl = '';
    this.motherId = undefined;
    this.fatherId = undefined;

    this.computeLayout();
    this.showEditor = false; // cerrar modal tras agregar
    this.alertSuccess('Persona agregada');
  }

  // Editar personas
  editId?: string;
  editFirstName = '';
  editLastName = '';
  editGender?: 'M' | 'F';
  editAdopted = false;
  editNicknamesInput = '';
  editBio = '';
  editBirthDate?: string;
  editDeathDate?: string;
  editImageUrl = '';
  editMotherId?: string;
  editFatherId?: string;

  onSelectEdit() {
    const p = this.people.find(x => x.id === this.editId);
    if (!p) return;
    this.editFirstName = p.firstName || '';
    this.editLastName = p.lastName || '';
    this.editGender = p.gender || undefined;
    this.editAdopted = !!p.adopted;
    this.editNicknamesInput = (p.nicknames || []).join(', ');
    this.editBio = p.bio || '';
    this.editBirthDate = p.birthDate || undefined;
    this.editDeathDate = p.deathDate || undefined;
    this.editImageUrl = p.imageUrl || '';
    this.editMotherId = p.motherId || undefined;
    this.editFatherId = p.fatherId || undefined;
  }

  editPerson(p: Person) {
    if (!this.ensureAuthorized('edit')) return;
    this.editId = p.id;
    this.onSelectEdit();
    this.showEditModal = true;
  }

  async deletePersonPrompt(p: Person) {
    // Siempre exigir código (no usar almacenado)
    this.refreshCodes();
    const anyWin = window as any;
    const validate = (val: string | number | null | undefined) => {
      const n = Number(val);
      return Number.isFinite(n) && this.isCodeValid(n);
    };
    if (anyWin && anyWin.Swal) {
      const res = await anyWin.Swal.fire({
        title: 'Código requerido',
        input: 'number',
        inputLabel: 'Ingresa el código de hoy',
        inputAttributes: { autocapitalize: 'off' },
        showCancelButton: true,
        confirmButtonText: 'Validar',
        preConfirm: (v: any) => {
          if (!validate(v)) {
            anyWin.Swal.showValidationMessage('Código incorrecto');
            return false;
          }
          return true;
        }
      });
      if (!res.isConfirmed) return;
    } else {
      const v = prompt('Código requerido:');
      if (!validate(v)) { alert('Código incorrecto'); return; }
    }
    const ok = this.family.deletePerson(p.id);
    if (ok) { this.alertSuccess('Persona eliminada'); this.computeLayout(); }
    else { this.alertError('No se pudo eliminar'); }
  }

  async onFileSelectedEdit(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      const dataUrl = await this.resizeImageFile(file, 320, 0.8);
      this.editImageUrl = dataUrl;
    } catch {
      this.alertError('No se pudo procesar la imagen');
    } finally {
      input.value = '';
    }
  }

  saveEditPerson() {
    if (!this.ensureAuthorized('edit')) return;
    if (!this.editId) { this.alertError('Selecciona una persona'); return; }
    if (!this.editFirstName || !this.editGender || !this.editMotherId || !this.editFatherId) {
      this.alertError('Completa: nombre, sexo, madre y padre');
      return;
    }
    const nicknames = this.editNicknamesInput
      .split(',')
      .map(s => s.trim())
      .filter(Boolean);
    const ok = this.family.updatePerson({
      id: this.editId,
      firstName: this.editFirstName,
      lastName: this.editLastName,
      nicknames,
      bio: this.editBio,
      birthDate: this.editBirthDate,
      deathDate: this.editDeathDate,
      gender: this.editGender,
      adopted: this.editAdopted,
      imageUrl: this.editImageUrl,
      motherId: this.editMotherId,
      fatherId: this.editFatherId,
    } as any);
    if (ok) {
      this.alertSuccess('Cambios guardados');
      this.computeLayout();
      this.showEditModal = false; // cerrar modal tras editar
    } else {
      this.alertError('No se pudo actualizar');
    }
  }

  deleteCurrentPerson() {
    if (!this.ensureAuthorized('edit')) return;
    if (!this.editId) { this.alertError('Selecciona una persona'); return; }
    const anyWin = window as any;
    const doDelete = () => {
      const ok = this.family.deletePerson(this.editId!);
      if (ok) {
        this.alertSuccess('Persona eliminada');
        this.computeLayout();
        this.showEditModal = false; // cerrar modal tras eliminar
        this.editId = undefined;
      } else {
        this.alertError('No se pudo eliminar');
      }
    };
    if (anyWin && anyWin.Swal) {
      anyWin.Swal.fire({
        icon: 'warning',
        title: 'Eliminar persona',
        text: 'Esta acción no se puede deshacer',
        showCancelButton: true,
        confirmButtonText: 'Eliminar',
        confirmButtonColor: '#dc3545'
      }).then((res: any) => { if (res.isConfirmed) doDelete(); });
    } else {
      if (confirm('¿Eliminar esta persona?')) doDelete();
    }
  }

  // Export PNG (HD)
  async exportPng() {
    const scale = 2; // HD scale factor
    const width = Math.max(1, this.containerWidth);
    const height = Math.max(1, this.containerHeight);
    const canvas = document.createElement('canvas');
    canvas.width = Math.ceil(width * scale);
    canvas.height = Math.ceil(height * scale);
    const ctx = canvas.getContext('2d');
    if (!ctx) return;
    ctx.scale(scale, scale);

    // background
    ctx.fillStyle = '#fafbfc';
    ctx.fillRect(0, 0, width, height);

    // draw links (smooth cubic)
    ctx.strokeStyle = '#8ba3bd';
    ctx.lineWidth = 2;
    for (const l of this.links) {
      const midY = (l.y1 + l.y2) / 2;
      ctx.beginPath();
      ctx.moveTo(l.x1, l.y1);
      ctx.bezierCurveTo(l.x1, midY, l.x2, midY, l.x2, l.y2);
      ctx.stroke();
    }

    // draw nodes
    const NODE_W = 180;
    const NODE_H = 200;
    const R = 12;
    for (const n of this.nodes) {
      // card with clip
      ctx.save();
      this.roundedRect(ctx, n.x, n.y, NODE_W, NODE_H, R);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.lineWidth = 2;
      ctx.strokeStyle = n.person.gender === 'M' ? '#60a5fa' : (n.person.gender === 'F' ? '#f472b6' : '#e3e8ef');
      ctx.stroke();
      this.roundedRect(ctx, n.x, n.y, NODE_W, NODE_H, R);
      ctx.clip();

      // avatar area
      const imgSize = 48;
      const imgX = n.x + 8;
      const imgY = n.y + 8;
      const src = this.safeExportImage(n.person.imageUrl);
      // draw synchronously if data URL; otherwise fallback default
      await this.drawImageFit(ctx, src, imgX, imgY, imgSize, imgSize);

      // gender symbol
      let namePrefix = '';
      if (n.person.gender === 'M') namePrefix = '♂ ';
      else if (n.person.gender === 'F') namePrefix = '♀ ';
      // name
      ctx.fillStyle = '#243142';
      ctx.font = '700 14px system-ui, -apple-system, Segoe UI, Roboto, Ubuntu, Cantarell, Noto Sans, Arial, Helvetica, sans-serif';
      ctx.fillText(`${namePrefix}${(n.person.firstName + ' ' + n.person.lastName).trim()}`, n.x + 8, n.y + 74);

      // nicknames (wrapped up to 2 lines)
      if (n.person.nicknames && n.person.nicknames.length) {
        ctx.fillStyle = '#516078';
        ctx.font = '12px system-ui, -apple-system, Segoe UI, Roboto, Ubuntu, Cantarell, Noto Sans, Arial, Helvetica, sans-serif';
        const nk = `Apodos: ${n.person.nicknames.join(', ')}`;
        const lines = this.wrapText(ctx, nk, NODE_W - 16, 2);
        let yy = n.y + 90;
        for (let i = 0; i < lines.length; i++) { ctx.fillText(lines[i], n.x + 8, yy); yy += 14; }
      }

      // dates
      const dates: string[] = [];
      if (n.person.birthDate) dates.push(`Nac.: ${n.person.birthDate}`);
      if (n.person.deathDate) dates.push(`Fallec.: ${n.person.deathDate}`);
      const ageD = this.ageAtDeath(n.person);
      if (ageD !== null) dates.push(`Edad al fallecer: ${ageD} años`);
      else {
        const ageC = this.ageCurrent(n.person);
        if (ageC !== null) dates.push(`Edad: ${ageC} años`);
      }
      if (dates.length) {
        ctx.fillStyle = '#516078';
        ctx.font = '12px system-ui, -apple-system, Segoe UI, Roboto, Ubuntu, Cantarell, Noto Sans, Arial, Helvetica, sans-serif';
        const dlines = this.wrapText(ctx, dates.join(' • '), NODE_W - 16, 2);
        let dy = n.y + 106;
        for (let i = 0; i < dlines.length; i++) { ctx.fillText(dlines[i], n.x + 8, dy); dy += 14; }
      }

      // adopted badge
      if (n.person.adopted) {
        const badgeText = 'Adoptado';
        ctx.fillStyle = '#fde68a';
        this.roundedRect(ctx, n.x + 8, n.y + 124, 72, 18, 9);
        ctx.fill();
        ctx.fillStyle = '#7a5d00';
        ctx.font = '11px system-ui, -apple-system, Segoe UI, Roboto, Ubuntu, Cantarell, Noto Sans, Arial, Helvetica, sans-serif';
        ctx.fillText(badgeText, n.x + 12, n.y + 137);
      }

      // bio (clamped visually – we draw up to ~2 lines)
      if (n.person.bio) {
        ctx.fillStyle = '#3e4a5e';
        ctx.font = '12px system-ui, -apple-system, Segoe UI, Roboto, Ubuntu, Cantarell, Noto Sans, Arial, Helvetica, sans-serif';
        const maxWidth = NODE_W - 16;
        let text = n.person.bio;
        let y = n.y + 160;
        const lines: string[] = [];
        for (const part of text.split(/\s+/)) {
          const last = lines.length ? lines[lines.length - 1] : '';
          const test = last ? last + ' ' + part : part;
          const w = ctx.measureText(test).width;
          if (w <= maxWidth) {
            if (lines.length) lines[lines.length - 1] = test; else lines.push(test);
          } else {
            if (last) lines.push(part); else lines.push(part);
          }
          if (lines.length > 2) break;
        }
        const render = lines.slice(0, 2);
        if (render.length) ctx.fillText(render[0], n.x + 8, y);
        if (render.length > 1) ctx.fillText(render[1], n.x + 8, y + 14);
      }
      ctx.restore();
    }

    canvas.toBlob((blob) => {
      if (!blob) return;
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = 'arbol-genealogico.png';
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }, 'image/png');
  }

  private roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  private wrapText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number, maxLines: number): string[] {
    const words = text.split(/\s+/);
    const lines: string[] = [];
    let current = '';
    for (const word of words) {
      const test = current ? current + ' ' + word : word;
      if (ctx.measureText(test).width <= maxWidth) {
        current = test;
      } else {
        if (current) lines.push(current); else lines.push(word);
        current = '';
        if (lines.length >= maxLines) break;
        // re-evaluate current word for next line if we broke early
        if (ctx.measureText(word).width <= maxWidth) current = word;
      }
    }
    if (current && lines.length < maxLines) lines.push(current);
    if (lines.length > maxLines) return lines.slice(0, maxLines);
    return lines;
  }
  private async drawImageFit(ctx: CanvasRenderingContext2D, src: string, x: number, y: number, w: number, h: number) {
    const img = await this.loadImage(src);
    // cover
    const ratio = img.width / img.height;
    const targetRatio = w / h;
    let sx = 0, sy = 0, sw = img.width, sh = img.height;
    if (ratio > targetRatio) {
      // wider: crop sides
      const newW = img.height * targetRatio;
      sx = (img.width - newW) / 2;
      sw = newW;
    } else {
      // taller: crop top/bottom
      const newH = img.width / targetRatio;
      sy = (img.height - newH) / 2;
      sh = newH;
    }
    ctx.drawImage(img, sx, sy, sw, sh, x, y, w, h);
  }

  private loadImage(src: string): Promise<HTMLImageElement> {
    return new Promise((resolve) => {
      const i = new Image();
      // Avoid CORS taint by preferring data URLs; if not data, fallback to default
      if (!src.startsWith('data:')) {
        i.src = this.defaultImage();
      } else {
        i.src = src;
      }
      i.onload = () => resolve(i);
      i.onerror = () => { i.src = this.defaultImage(); };
    });
  }

  // Layout
  private computeLayout() {
    const people = this.people;
    const byId = new Map(people.map(p => [p.id, p] as const));
    const levelMemo = new Map<string, number>();

    const levelOf = (id: string, stack = new Set<string>()): number => {
      if (levelMemo.has(id)) return levelMemo.get(id)!;
      if (stack.has(id)) return 0; // break cycles defensively
      stack.add(id);
      const p = byId.get(id);
      if (!p) {
        levelMemo.set(id, 0);
        return 0;
      }
      const parents = [p.motherId, p.fatherId].filter(Boolean) as string[];
      if (parents.length === 0) {
        levelMemo.set(id, 0);
        return 0;
      }
      const parentLevels = parents.map(pid => levelOf(pid, stack));
      const lvl = Math.max(...parentLevels) + 1;
      levelMemo.set(id, lvl);
      stack.delete(id);
      return lvl;
    };

    const nodes: NodeUI[] = people.map(p => ({
      id: p.id,
      person: p,
      level: levelOf(p.id),
      x: 0,
      y: 0,
    }));

    const NODE_W = 180;
    const NODE_H = 180;
    const GAP_X = 50;
    const GAP_Y = 120;
    const MARGIN = 24;

    const nodesByLevel = new Map<number, NodeUI[]>();
    for (const n of nodes) {
      const arr = nodesByLevel.get(n.level) ?? [];
      arr.push(n);
      nodesByLevel.set(n.level, arr);
    }
    // Sort within level for stability
    for (const arr of nodesByLevel.values()) {
      arr.sort((a, b) => {
        const la = (a.person.lastName || '').localeCompare(b.person.lastName || '');
        if (la !== 0) return la;
        return (a.person.firstName || '').localeCompare(b.person.firstName || '');
      });
    }

    const nodeMap = new Map<string, NodeUI>();
    let maxX = 0;
    let maxLevel = 0;

    const ensureNonOverlap = (arr: NodeUI[]) => {
      arr.sort((a, b) => a.x - b.x);
      for (let i = 1; i < arr.length; i++) {
        const prev = arr[i - 1];
        const cur = arr[i];
        if (cur.x < prev.x + NODE_W + GAP_X) {
          cur.x = prev.x + NODE_W + GAP_X;
        }
      }
    };

    // Position per level
    const sortedLevels = Array.from(nodesByLevel.keys()).sort((a, b) => a - b);
    const placedPrevLevels = new Map<string, NodeUI>();

    for (const lvl of sortedLevels) {
      const arr = nodesByLevel.get(lvl)!;
      let nextX = MARGIN;

      // First pass: try to place children under average of parents
      for (const n of arr) {
        const p = n.person;
        const parents = [p.motherId, p.fatherId].filter(Boolean) as string[];
        let x = Number.NaN;
        const parentNodes = parents.map(pid => placedPrevLevels.get(pid)).filter(Boolean) as NodeUI[];
        if (parentNodes.length > 0) {
          const avg = parentNodes.reduce((acc, pn) => acc + pn.x + NODE_W / 2, 0) / parentNodes.length;
          x = Math.max(MARGIN, Math.round(avg - NODE_W / 2));
        } else {
          x = nextX;
        }
        n.x = x;
        n.y = MARGIN + lvl * (NODE_H + GAP_Y);
        nodeMap.set(n.id, n);
        maxX = Math.max(maxX, n.x + NODE_W);
        maxLevel = Math.max(maxLevel, lvl);
        nextX = Math.max(nextX, n.x + NODE_W + GAP_X);
      }

      // Ensure no overlap inside level
      ensureNonOverlap(arr);

      // Save in placed map for children levels
      for (const n of arr) {
        placedPrevLevels.set(n.id, n);
      }
    }

    const links: LinkUI[] = [];
    for (const n of nodes) {
      const p = n.person;
      for (const pid of [p.motherId, p.fatherId]) {
        if (!pid) continue;
        const parent = nodeMap.get(pid);
        if (!parent) continue;
        links.push({
          fromId: parent.id,
          toId: n.id,
          x1: parent.x + NODE_W / 2,
          y1: parent.y + NODE_H,
          x2: n.x + NODE_W / 2,
          y2: n.y,
        });
      }
    }

    this.nodes = nodes;
    this.links = links;
    this.containerWidth = Math.max(800, Math.ceil(maxX + MARGIN));
    this.containerHeight = Math.ceil(MARGIN + (maxLevel + 1) * (NODE_H + GAP_Y));
    // Ensure it fills at least the viewport
    this.updateViewportMinSize();
  }

  pathFor(l: LinkUI): string {
    // Smooth cubic path
    const midY = (l.y1 + l.y2) / 2;
    return `M ${l.x1} ${l.y1} C ${l.x1} ${midY}, ${l.x2} ${midY}, ${l.x2} ${l.y2}`;
  }

  defaultImage(): string {
    const svg = `<?xml version='1.0' encoding='UTF-8'?>
<svg xmlns='http://www.w3.org/2000/svg' width='120' height='120' viewBox='0 0 120 120'>
  <defs>
    <linearGradient id='g' x1='0' y1='0' x2='0' y2='1'>
      <stop offset='0%' stop-color='#dde7f3'/>
      <stop offset='100%' stop-color='#f1f5fb'/>
    </linearGradient>
  </defs>
  <rect width='120' height='120' rx='12' ry='12' fill='url(#g)'/>
  <circle cx='60' cy='46' r='20' fill='#b6c4d6'/>
  <path d='M24 98c0-16 16-28 36-28s36 12 36 28' fill='#c7d3e3'/>
  <rect x='0.5' y='0.5' width='119' height='119' rx='12' ry='12' fill='none' stroke='rgba(0,0,0,0.08)'/>
 </svg>`;
    return 'data:image/svg+xml;utf8,' + encodeURIComponent(svg);
  }

  private safeExportImage(url?: string): string {
    if (!url) return this.defaultImage();
    if (url.startsWith('data:')) return url; // safe for canvas
    // Fallback to default to avoid CORS taint
    return this.defaultImage();
  }

  // Image upload + resize
  async onFileSelected(event: Event) {
    const input = event.target as HTMLInputElement;
    const file = input.files && input.files[0];
    if (!file) return;
    try {
      const dataUrl = await this.resizeImageFile(file, 320, 0.8);
      this.imageUrl = dataUrl; // save resized preview/data
    } catch {
      alert('No se pudo procesar la imagen. Intenta con otra.');
    } finally {
      input.value = '';
    }
  }

  private resizeImageFile(file: File, maxSide = 320, quality = 0.8): Promise<string> {
    return new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => {
        const img = new Image();
        img.onload = () => {
          const { width, height } = img;
          const scale = Math.min(1, maxSide / Math.max(width, height));
          const w = Math.max(1, Math.round(width * scale));
          const h = Math.max(1, Math.round(height * scale));
          const canvas = document.createElement('canvas');
          canvas.width = w;
          canvas.height = h;
          const ctx = canvas.getContext('2d');
          if (!ctx) return reject(new Error('ctx'));
          ctx.drawImage(img, 0, 0, w, h);
          // Prefer JPEG to keep size small
          const out = canvas.toDataURL('image/jpeg', quality);
          resolve(out);
        };
        img.onerror = () => reject(new Error('img'));
        img.src = String(fr.result);
      };
      fr.onerror = () => reject(new Error('fr'));
      fr.readAsDataURL(file);
    });
  }

  onImgError(ev: Event, p: Person) {
    const el = ev.target as HTMLImageElement;
    el.src = this.defaultImage();
    el.onerror = null;
  }

  // SweetAlert2 helpers with graceful fallback
  private alertSuccess(title: string, text?: string) {
    const anyWin = window as any;
    if (anyWin && anyWin.Swal) {
      anyWin.Swal.fire({ icon: 'success', title, text, confirmButtonText: 'OK' });
    } else {
      alert(title + (text ? ('\n' + text) : ''));
    }
  }

  private alertError(title: string, text?: string) {
    const anyWin = window as any;
    if (anyWin && anyWin.Swal) {
      anyWin.Swal.fire({ icon: 'error', title, text, confirmButtonText: 'OK' });
    } else {
      alert(title + (text ? ('\n' + text) : ''));
    }
  }

  // Photo viewer
  showPhoto = false;
  photoSrc = '';
  openPhoto(p: Person) {
    this.photoSrc = p.imageUrl || this.defaultImage();
    this.showPhoto = true;
  }
  closePhoto() {
    this.showPhoto = false;
    this.photoSrc = '';
  }

  // Eliminar (siempre exige código)
  openDeleteAuth() {
    this.inputEditCode = '';
    this.refreshCodes();
    this.todayStr = this.formatToday();
    this.showEditAuth = true; // siempre pide código, no usa el guardado
  }

  // Logout: clear stored auth code and close modals
  logout() {
    try { localStorage.removeItem(this.authStorageKey); } catch {}
    this.showAuth = false;
    this.showEditor = false;
    this.showEditAuth = false;
    this.showEditModal = false;
    this.inputCode = '';
    this.inputEditCode = '';
    this.alertSuccess('Sesión cerrada');
  }
}
