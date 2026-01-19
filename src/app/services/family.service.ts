import { Injectable } from '@angular/core';
import { BehaviorSubject } from 'rxjs';
import { Person } from '../models/person';

@Injectable({ providedIn: 'root' })
export class FamilyService {
  private readonly storageKey = 'familyTreeData';
  private readonly peopleSubject = new BehaviorSubject<Person[]>(this.loadInitial());
  readonly people$ = this.peopleSubject.asObservable();
  // File System Access API handle (if connected by user)
  private fileHandle: any | undefined;

  constructor() {
    // Intentar cargar semilla desde /family.json si no hay datos locales
    this.tryLoadSeedFromPublic();
  }

  private loadInitial(): Person[] {
    try {
      const raw = localStorage.getItem(this.storageKey);
      if (raw) {
        const parsed = JSON.parse(raw) as Person[];
        if (Array.isArray(parsed)) return parsed;
      }
    } catch {}
    // Sin datos locales: el constructor intentará cargar /family.json como semilla
    return [];
  }

  private persist() {
    // If a local JSON file is connected, try to save to it.
    if (this.fileHandle) {
      void this.saveToFile();
      return;
    }
    // Fallback: localStorage
    try { localStorage.setItem(this.storageKey, JSON.stringify(this.peopleSubject.value)); } catch {}
  }

  private async tryLoadSeedFromPublic() {
    try {
      // Si ya hay datos en localStorage, no sobrescribir
      const existing = localStorage.getItem(this.storageKey);
      if (existing) return;
      const res = await fetch('/family.json', { cache: 'no-store' });
      if (!res.ok) return;
      const data = await res.json();
      if (Array.isArray(data)) {
        this.peopleSubject.next(data as Person[]);
        try { localStorage.setItem(this.storageKey, JSON.stringify(data)); } catch {}
      }
    } catch {
      // Ignorar errores (archivo no existe o entorno sin fetch)
    }
  }

  get people(): Person[] {
    return this.peopleSubject.value;
  }

  getById(id?: string): Person | undefined {
    if (!id) return undefined;
    return this.peopleSubject.value.find(p => p.id === id);
  }

  addPerson(input: Omit<Person, 'id'>): Person {
    const id = this.genId();
    const person: Person = {
      id,
      firstName: input.firstName?.trim() || 'Nombre',
      lastName: input.lastName?.trim() || 'Apellido',
      gender: input.gender === 'M' || input.gender === 'F' ? input.gender : undefined,
      adopted: Boolean(input.adopted),
      nicknames: (input.nicknames ?? []).map(n => n.trim()).filter(Boolean),
      bio: input.bio?.trim(),
      birthDate: input.birthDate || undefined,
      deathDate: input.deathDate || undefined,
      imageUrl: input.imageUrl?.trim(),
      fullImageUrl: input.fullImageUrl?.trim(),
      motherId: input.motherId || undefined,
      fatherId: input.fatherId || undefined
    };
    const next = [...this.peopleSubject.value, person];
    this.peopleSubject.next(next);
    this.persist();
    return person;
  }

  updatePerson(update: Person): boolean {
    const list = this.peopleSubject.value.slice();
    const idx = list.findIndex(p => p.id === update.id);
    if (idx === -1) return false;
    const next: Person = {
      ...list[idx],
      firstName: update.firstName?.trim() || list[idx].firstName,
      lastName: update.lastName?.trim() || list[idx].lastName,
      gender: update.gender === 'M' || update.gender === 'F' ? update.gender : list[idx].gender,
      adopted: typeof update.adopted === 'boolean' ? update.adopted : list[idx].adopted,
      nicknames: (update.nicknames ?? list[idx].nicknames ?? []).map(n => n.trim()).filter(Boolean),
      bio: update.bio?.trim(),
      birthDate: update.birthDate || undefined,
      deathDate: update.deathDate || undefined,
      imageUrl: update.imageUrl?.trim(),
      fullImageUrl: update.fullImageUrl?.trim() ?? list[idx].fullImageUrl,
      motherId: update.motherId || undefined,
      fatherId: update.fatherId || undefined,
      id: list[idx].id
    };
    list[idx] = next;
    this.peopleSubject.next(list);
    this.persist();
    return true;
  }

  exportJson(pretty = true): string {
    return JSON.stringify(this.peopleSubject.value, null, pretty ? 2 : 0);
  }

  downloadJson(filename = 'family.json') {
    const blob = new Blob([this.exportJson(true)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  private genId(): string {
    const alphabet = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789';
    const make = () => {
      let out = '';
      try {
        const arr = new Uint32Array(10);
        crypto.getRandomValues(arr);
        for (let i = 0; i < 10; i++) out += alphabet[arr[i] % alphabet.length];
        return out;
      } catch {
        for (let i = 0; i < 10; i++) out += alphabet[Math.floor(Math.random() * alphabet.length)];
        return out;
      }
    };
    let id = make();
    const seen = new Set(this.peopleSubject.value.map(p => p.id));
    let attempts = 0;
    while (seen.has(id) && attempts < 5) {
      id = make();
      attempts++;
    }
    if (seen.has(id)) {
      // extreme fallback; append time hash and trim to 10
      id = (make().slice(0, 8) + (Date.now() % 100).toString().padStart(2, '0')).slice(0, 10);
    }
    return id;
  }

  deletePerson(id: string): boolean {
    const list = this.peopleSubject.value;
    if (!list.some(p => p.id === id)) return false;
    const next = list
      .filter(p => p.id !== id)
      .map(p => ({
        ...p,
        motherId: p.motherId === id ? undefined : p.motherId,
        fatherId: p.fatherId === id ? undefined : p.fatherId,
      }));
    this.peopleSubject.next(next);
    this.persist();
    return true;
  }

  // ------- Local JSON file support (File System Access API) -------
  get hasFileAccess(): boolean { return !!this.fileHandle; }

  async pickJsonFile(): Promise<void> {
    try {
      // @ts-ignore
      const picker: any = (window as any).showOpenFilePicker;
      if (!picker) throw new Error('File System Access API no disponible');
      const [handle]: any[] = await (window as any).showOpenFilePicker({
        types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }],
        excludeAcceptAllOption: true,
        multiple: false,
      });
      this.fileHandle = handle;
      await this.loadFromFile();
    } catch (e) {
      // noop if user cancels or API not available
    }
  }

  async saveToFile(): Promise<void> {
    if (!this.fileHandle) {
      try {
        // @ts-ignore
        const saver: any = (window as any).showSaveFilePicker;
        if (!saver) throw new Error('File System Access API no disponible');
        this.fileHandle = await saver({
          suggestedName: 'family.json',
          types: [{ description: 'JSON', accept: { 'application/json': ['.json'] } }],
          excludeAcceptAllOption: true,
        });
      } catch { return; }
    }
    try {
      const writable = await this.fileHandle.createWritable();
      await writable.write(new Blob([this.exportJson(true)], { type: 'application/json' }));
      await writable.close();
    } catch {
      // If permission denied or error, drop handle so we fallback next time
      this.fileHandle = undefined;
    }
  }

  private async loadFromFile(): Promise<void> {
    if (!this.fileHandle) return;
    try {
      const file = await this.fileHandle.getFile();
      const text = await file.text();
      const data = JSON.parse(text) as Person[];
      if (Array.isArray(data)) {
        this.peopleSubject.next(data);
        // also mirror to localStorage as backup
        try { localStorage.setItem(this.storageKey, JSON.stringify(data)); } catch {}
      }
    } catch {
      // ignore parse errors
    }
  }
}
