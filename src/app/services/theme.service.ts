import { Injectable, signal, inject } from '@angular/core';
import { TranslateService } from '@ngx-translate/core';
import { firstValueFrom } from 'rxjs';

export type Language = 'es' | 'en' | 'pt';

/** Idiomas válidos del contrato (docs/new-changes.md § Idioma). */
export const IDIOMAS: readonly Language[] = ['es', 'en', 'pt'];

@Injectable({ providedIn: 'root' })
export class ThemeService {
  private translate = inject(TranslateService);
  private readonly langKey = 'preferred_language';

  public currentLanguage = signal<Language>('es');

  constructor() {
    this.translate.addLangs([...IDIOMAS]);
    // Detecta el idioma (pero NO carga el JSON todavía: eso lo hace el
    // APP_INITIALIZER para que el primer render ya salga en el idioma correcto)
    const lang = this.detectarIdioma();
    this.currentLanguage.set(lang);
    document.documentElement.setAttribute('lang', lang);
    if (lang !== this.langDeUrl()) localStorage.setItem(this.langKey, lang);
  }

  /**
   * Para APP_INITIALIZER: carga el JSON del idioma ANTES del primer render.
   * Si falla la carga, sigue igual (fallbackLang: 'es' en app.config).
   */
  cargarIdiomaInicial(): Promise<void> {
    return firstValueFrom(this.translate.use(this.currentLanguage()))
      .then(() => undefined)
      .catch(() => undefined);
  }

  /**
   * Idioma según prioridad del contrato:
   *   1. ?lang= en la dirección (llega en la URL del iframe: es | en | pt)
   *   2. elección guardada en localStorage
   *   3. idioma del navegador (en → en; resto → es)
   *
   * El idioma de la URL NO se persiste: cada visita del showroom llega con su
   * propio ?lang y una visita standalone no debe heredarlo.
   */
  private detectarIdioma(): Language {
    const deUrl = this.langDeUrl();
    if (deUrl) return deUrl;

    const saved = localStorage.getItem(this.langKey);
    if (saved && (IDIOMAS as readonly string[]).includes(saved)) {
      return saved as Language;
    }

    const browser = (navigator.language ?? '').toLowerCase();
    return browser.startsWith('en') ? 'en' : 'es';
  }

  /** Idioma pedido en la URL (?lang=), o null si no es válido. */
  private langDeUrl(): Language | null {
    try {
      const param = new URLSearchParams(window.location.search).get('lang');
      return param && (IDIOMAS as readonly string[]).includes(param)
        ? (param as Language)
        : null;
    } catch {
      return null; // entorno sin location
    }
  }

  /** Ciclo es → en → pt → es (reservado para un futuro selector). */
  toggleLanguage(): void {
    const orden: Language[] = ['es', 'en', 'pt'];
    const i = orden.indexOf(this.currentLanguage());
    this.setLanguage(orden[(i + 1) % orden.length]);
  }

  setLanguage(lang: Language, persistir = true): void {
    this.currentLanguage.set(lang);
    if (persistir) localStorage.setItem(this.langKey, lang);
    document.documentElement.setAttribute('lang', lang);
    this.translate.use(lang).subscribe();
  }
}
