import {ApplicationConfig, APP_INITIALIZER, importProvidersFrom, provideZoneChangeDetection} from '@angular/core';
import { provideRouter } from '@angular/router';
import { TranslateModule, TranslateService } from '@ngx-translate/core';
import { provideTranslateHttpLoader } from '@ngx-translate/http-loader';
import { routes } from './app.routes';
import {provideAnimations} from '@angular/platform-browser/animations';
import {provideHttpClient} from '@angular/common/http';
import { ThemeService } from './services/theme.service';

/**
 * Carga el JSON del idioma (?lang= > localStorage > navegador) ANTES del
 * primer render: así ?lang=en nunca muestra un frame en español (contrato:
 * "Con ?lang=en no queda ningún texto en español").
 */
export function inicializarIdioma(theme: ThemeService): () => Promise<void> {
  return () => theme.cargarIdiomaInicial();
}

export const appConfig: ApplicationConfig = {
  providers: [
    provideZoneChangeDetection({ eventCoalescing: true }),
    provideRouter(routes),
    provideAnimations(),
    provideHttpClient(),
    {
      provide: APP_INITIALIZER,
      useFactory: inicializarIdioma,
      deps: [ThemeService],
      multi: true
    },
    importProvidersFrom(
      TranslateModule.forRoot({
        defaultLanguage: 'es',
        fallbackLang: 'es'
      })
    ),
    provideTranslateHttpLoader({ prefix: './assets/i18n/', suffix: '.json' })
  ]
};
