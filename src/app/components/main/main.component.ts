import { Component, ElementRef, ViewChild, signal, computed, inject, ChangeDetectorRef, effect, HostListener } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TopBarComponent } from '../top-bar/top-bar.component';
import { EdificioOverlay } from '../edificio-overlay/edificio-overlay.component';
import { BuildingDataService } from '../../services/building-data.service';
import { Apartment, Floor } from '../../models/building.models';
import { TranslatePipe } from '@ngx-translate/core';
import { SidenavComponent } from '../sidenav/sidenav.component';
import { GalleryCarouselComponent } from '../gallery-carousel/gallery-carousel.component';
import { MediaPreloadService } from '../../services/media-preload.service';
import { ParentBridgeService } from '../../services/parent-bridge.service';
import { ThemeService } from '../../services/theme.service';
import { UnidadExterna, codigoDeUnidad } from '../../models/embed-protocol';

type AppState = 'INICIO' | 'NAVEGANDO_360' | 'ADENTRO';
type Perspectiva = 'FRENTE' | 'DERECHA' | 'IZQUIERDA' | 'DETRAS';

interface VideoStep {
  video: string;
  poster: string;
  targetState: AppState;
  targetPerspectiva: Perspectiva;
}

@Component({
  selector: 'app-main',
  standalone: true,
  imports: [CommonModule, TopBarComponent, EdificioOverlay, TranslatePipe, SidenavComponent, GalleryCarouselComponent],
  templateUrl: './main.component.html',
  styleUrls: ['./main.component.css']
})
export class MainComponent {
  private buildingService = inject(BuildingDataService);
  private cdr = inject(ChangeDetectorRef);
  private mediaCache = inject(MediaPreloadService);
  private bridge = inject(ParentBridgeService);

  @ViewChild('mainVideo') videoElement!: ElementRef<HTMLVideoElement>;

  /**
   * Versión de video elegida ANTES de asignar el src (contrato § Videos):
   * en pantallas táctiles o angostas usamos los720p empaquetados en
   * videos/720p/ (-30% de descarga); en desktop, los1080p originales.
   */
  readonly usa720p =
    typeof matchMedia !== 'undefined' &&
    matchMedia('(max-width: 767px), (pointer: coarse)').matches;

  /** Base de las transiciones:1080p (desktop) o720p (móvil) */
  private readonly pathVideos = this.usa720p ? 'videos/720p/' : 'videos/';
  private pathFotos = 'fotos/';

  isSidenavOpen = signal<boolean>(false);
  estadoActual = signal<AppState>('INICIO');
  perspectivaActual = signal<Perspectiva>('FRENTE');
  isAnimating = signal<boolean>(false);
  isLoading = signal<boolean>(true);
  isVideoPlaying = signal<boolean>(false);
  isFullscreen = signal<boolean>(false);
  /** El póster permanece visible (z-index) hasta que el video confirma frame compuesto */
  posterOculto = signal<boolean>(false);

  // Obtenemos los pisos sincronizados desde el servicio (JSON + Firebase)
  edificioCompleto = this.buildingService.edificioPisos;
  pisoActual = signal<Floor | null>(null);

  currentPoster = signal<string>(`${this.pathFotos}intro.webp`);
  /**
   * Fondo extendido (Fase 5): copia del póster en COVERAGE que llena la
   * ventana por detrás del contenido en CONTAIN. Solo cambia en onVideoEnded
   * (corte atómico junto con el video→póster) — NO en el bloque 2 de
   * onVideoTimeUpdate, para que el fondo no "salte" a mitad del vuelo.
   */
  backdropPoster = signal<string>(`${this.pathFotos}intro.webp`);
  currentVideoUrl = signal<string>('');

  mostrarOverlay = computed(() => this.estadoActual() === 'ADENTRO' && !this.isAnimating());

  /** Modo embebido (iframe del showroom): UI reducida al recorrido — ver docs/embed-protocol.md */
  readonly embebido = this.bridge.esEmbebido();

  /** FOCUS_UNIT (2.0): código de la unidad que el showroom pidió "ver en 3D" (resaltada). */
  unidadResaltada = signal<string | null>(null);

  /** Seq del último FOCUS_UNIT ya aplicado (evita re-aplicar cuando cambian los pisos). */
  private focusConsumido = -1;

  // --- Lectura interna para el showroom de prueba (?debug=1) ---
  // No es parte de la UI: muestra viewport, calidad de video elegida, idioma
  // y estado, para poder verificar el comportamiento desde el harness.
  readonly debugActivo =
    typeof location !== 'undefined' && new URLSearchParams(location.search).has('debug');
  readonly theme = inject(ThemeService);
  readonly debugVw = signal(typeof window !== 'undefined' ? window.innerWidth : 0);
  readonly debugVh = signal(typeof window !== 'undefined' ? window.innerHeight : 0);

  @HostListener('window:resize')
  onWindowResize() {
    this.debugVw.set(window.innerWidth);
    this.debugVh.set(window.innerHeight);
  }

  // Contornos clickeables del edificio por perspectiva (coords en lienzo 1920x1080)
  // Trazados actualizados de los SVGs nuevos (public/fotos/*_svg.svg): se
  // reemplazaron cuando cambiaron videos y fotos, y se agregó la parada DETRAS.
  private readonly contornosEdificio: Record<Perspectiva, { d: string; x: number; y: number }> = {
    FRENTE: {
      d: 'M0.519043 63.0045L30.519 789.005L146.019 855.005L338.019 720.005L362.019 48.0045L306.019 44.0045V8.00452L264.019 0.504517L190.019 8.00452V44.0045L0.519043 63.0045Z',
      x: 778, y: 151
    },
    DERECHA: {
      d: 'M0.513 34.5L18.513 735L234.013 840.5L336.013 784.5L358.013 0.5H222.513V34.5H0.513Z',
      x: 783, y: 158
    },
    IZQUIERDA: {
      d: 'M355.014 52.5018L328.014 785.502L224.014 840.502L11.0144 743.002L8.51443 532.502L17.0144 528.502L0.514435 5.5018L49.5144 0.501801L120.514 5.5018V37.5018L355.014 52.5018Z',
      x: 782, y: 156
    },
    DETRAS: {
      d: 'M0.515104 44.5012L21.5151 750.001L139.015 805.501L336.015 685.501L354.015 33.0012L237.015 27.0012L187.515 31.0012V5.00122L136.515 0.501221L55.0151 5.00122V44.5012H0.515104Z',
      x: 781, y: 165
    }
  };

  contornoEdificio = computed(() => this.contornosEdificio[this.perspectivaActual()]);

  mostrarZonaEntrada = computed(() => this.estadoActual() === 'NAVEGANDO_360' && !this.isAnimating());

  zonaHover = signal<boolean>(false);
  mobileConfirmado = signal<boolean>(false);
  private esTactil = window.matchMedia('(hover: none)').matches;

  // Carrusel de renders (botón Galería)
  galeriaAbierta = signal<boolean>(false);
  tourAbierto = signal<boolean>(false);
  videosAbiertos = signal<boolean>(false);
  readonly imagenesRender: string[] = [
    'fotos/galeria-general/A-Render Principal Modificado (2).webp',
    'fotos/galeria-general/B-Render Secundario Modificado (1).webp',
    'fotos/galeria-general/C-Render Peatonal (1) (1).webp',
    'fotos/galeria-general/Copia de D-Render Terraza (1) (1).webp',
    'fotos/galeria-general/Copia de F-Render Interiro Quincho (1) (1).webp',
    'fotos/galeria-general/AP-IMG-3-v2-FULL-SIZE.webp',
    'fotos/galeria-general/T4 004 (1) (1).webp',
    'fotos/galeria-general/alto p ia 2-expanded.webp'
  ];

  // Tour 360 (menú hamburguesa) y videos del menú
  readonly imagenesTour360: string[] = [
    'fotos/tour360/Planta Monoambiaente.webp',
    'fotos/tour360/Planta Monoambiaente_A01.webp',
    'fotos/tour360/Planta Monoambiaente_B01.webp',
    'fotos/tour360/Planta Dpto 1 Dormitorio_A01.webp',
    'fotos/tour360/Planta Dpto 1 Dormitorio_A02.webp',
    'fotos/tour360/Planta Dpto 2 Dormitorios A01.webp',
    'fotos/tour360/Planta Dpto 2 Dormitorios A02.webp',
    'fotos/tour360/Planta Dpto 2 Dormitorios_B01.webp',
    'fotos/tour360/Planta Dpto 2 Dormitorios_B02.webp'
  ];

  readonly videosMenu: string[] = [
    'videos/videos-menu/ALTO PANORAMA T4 ANIMACION.mp4',
    'videos/videos-menu/ALTO PANORAMA T4 ANIMACION VERTICAL.mp4',
    'videos/videos-menu/Alto Panorama - video showroom (2).mp4'
  ];

  // Portada en video (videos-menu/00_Portada.mp4): mientras el usuario no toca
  // el botón de inicio, se reproduce en loop en estado INICIO (lógica de V1).
  // Para ocultarlo: poner en false (sin borrar nada).
  private readonly introVideoActivo: boolean = true;
  /** Se pone en true2s después de terminar de cargar la página (ver ngOnInit). */
  portadaLista = signal(false);
  mostrarIntroVideo = computed(() =>
    this.introVideoActivo && this.portadaLista() &&
    this.estadoActual() === 'INICIO' && !this.isVideoPlaying()
  );
  /** La portada se está yendo: fundido hacia el video de transición (intro.mp4). */
  portadaSaliendo = signal(false);
  /** Evita repetir la despedida mientras el video de transición sigue en INICIO. */
  private portadaDespidio = false;
  /** Velo blanco: suaviza el corte video (fondo nítido) ↔ plano de T (fondo blanco). */
  veloTop = signal(false);
  private veloTimer: ReturnType<typeof setTimeout> | null = null;
  private veloSeguro: ReturnType<typeof setTimeout> | null = null;

  onIntroCanPlay(video: HTMLVideoElement) {
    if (video.paused) {
      video.muted = true;
      video.play().catch(() => {});
    }
  }

  /**
   * Mantiene la copia difuminada de la portada (los bordes laterales)
   * sincronizada con el video principal: si se desfasan más de0.4s, la atrasa
   * o adelanta. Así los bordes muestran el MISMO momento del video que el
   * centro (p.ej. de noche) en vez de la foto estática.
   */
  sincronizarBackdropIntro(principal: HTMLVideoElement, copia: HTMLVideoElement) {
    if (Math.abs(copia.currentTime - principal.currentTime) > 0.4) {
      try {
        copia.currentTime = principal.currentTime;
      } catch {
        /* sin metadata aún: se reintenta en el próximo timeupdate */
      }
    }
  }

  /**
   * Copia difuminada del video de TRANSICIÓN (bordes laterales): se reproduce
   * junto al principal y se re-sincroniza si se desfasa más de0.3s. Si el
   * principal está en pausa (fin de la transición), la pausa — los bordes
   * vuelven a la foto difuminada (backdropPoster).
   */
  sincronizarVideoBackdrop(copia: HTMLVideoElement) {
    const principal = this.videoElement?.nativeElement;
    if (!principal) return;
    if (principal.paused) {
      if (!copia.paused) copia.pause();
      return;
    }
    if (copia.paused) copia.play().catch(() => {});
    if (Math.abs(copia.currentTime - principal.currentTime) > 0.3) {
      try {
        copia.currentTime = principal.currentTime;
      } catch {
        /* sin metadata aún: se reintenta en el próximo timeupdate */
      }
    }
  }

  // Recomendación de orientación (solo mobile) al llegar al top
  recomendacionOrientacion = signal<boolean>(false);
  private recomendacionTimer: ReturnType<typeof setTimeout> | null = null;

  private mostrarRecomendacionOrientacion() {
    this.recomendacionOrientacion.set(true);
    if (this.recomendacionTimer) clearTimeout(this.recomendacionTimer);
    this.recomendacionTimer = setTimeout(() => {
      this.recomendacionOrientacion.set(false);
      this.recomendacionTimer = null;
    }, 6000);
  }

  private cancelarRecomendacionOrientacion() {
    if (this.recomendacionTimer) {
      clearTimeout(this.recomendacionTimer);
      this.recomendacionTimer = null;
    }
    this.recomendacionOrientacion.set(false);
  }

  constructor() {

    effect(() => {
      const llegoAlTop = this.mostrarOverlay();
      const enPortrait = window.matchMedia('(orientation: portrait)').matches;
      if (llegoAlTop && this.esTactil && enPortrait) {
        this.mostrarRecomendacionOrientacion();
      } else {
        this.cancelarRecomendacionOrientacion();
      }
    });

    // Si el usuario gira el teléfono, la recomendación ya cumplió: ocultar
    window.matchMedia('(orientation: portrait)').addEventListener('change', (e) => {
      if (!e.matches) this.cancelarRecomendacionOrientacion();
    });

    // Al entrar al 360 (o volver a él) re-precachamos: refresca la caché HTTP
    // (max-age=600 en GH Pages) y garantiza pósters listos para la próxima flecha
    effect(() => {
      if (this.estadoActual() === 'NAVEGANDO_360') {
        this.precargarPosters360();
      }
    });

    // APP_READY 2.0: se envía cuando la PRIMERA IMAGEN ya está en pantalla
    // (no en ngOnInit — regla del contrato), con los códigos de las unidades
    // dibujadas. El flag garantiza que se envíe una sola vez.
    effect(() => {
      if (this.isLoading() || this.appReadyEnviado) return;
      this.appReadyEnviado = true;
      this.bridge.avisarListo(this.bridge.codigosDibujados(this.buildingService.pisosBase));
    });

    // FOCUS_UNIT 2.0: "Ver en 3D" desde la ficha del showroom → abrir ese
    // piso y resaltar la unidad. El código es el trackeado principal: si los
    // pisos llegan después, el effect se re-ejecuta y aplica recién ahí.
    effect(() => {
      const foco = this.bridge.focusSolicitado();
      if (!foco || foco.seq === this.focusConsumido) return;
      // No interrumpimos una animación en curso: el effect se re-ejecuta al
      // terminar (lee isAnimating/estadoActual) y aplica entonces.
      if (this.isAnimating()) return;

      const pisos = this.buildingService.edificioPisos();
      const piso = pisos.find(p =>
        p.apartamentos.some(a => codigoDeUnidad(p, a) === foco.code)
      );
      if (!piso) {
        // Sin pisos cargados aún: se re-ejecuta cuando lleguen (no consumir).
        // Con pisos cargados: código desconocido → consumir para no reintentar.
        if (pisos.length > 0) this.focusConsumido = foco.seq;
        return;
      }
      this.focusConsumido = foco.seq;

      if (this.estadoActual() !== 'ADENTRO') {
        // Fuera del recorrido: entramos directo a ese piso
        this.entrarEdificio(piso);
      } else {
        // Ya adentro: solo cambiamos de piso
        this.pisoActual.set({ ...piso });
        this.cdr.detectChanges();
      }
      // Se resalta al final: entrarEdificio/onFloorChanged limpian el resaltado previo
      this.unidadResaltada.set(foco.code);
    });

    // Info verídica de la web padre (iframe): aplica el CONFIG 2.0 por código
    // de Skale On (reemplazo total) cuando llega o cuando cargan los pisos.

    // Info verídica de la web padre (iframe): parchea estados/nombres de los
    // deptos cuando llega el CONFIG o cuando Firestore reemplaza los pisos.
    effect(() => {
      const cfg: UnidadExterna[] | null = this.bridge.unidadesConfig();
      const pisos = this.buildingService.edificioPisos();
      if (cfg && pisos.length) {
        this.bridge.aplicarConfig(pisos, cfg);
      }
    });

    // Tras recibir un CONFIG, refresca el piso visible para repintar los badges
    effect(() => {
      const v = this.bridge.configVersion();
      if (v === 0 || v === this.configAplicada) return;
      const p = this.pisoActual();
      if (p) {
        const fresco = this.buildingService.edificioPisos().find((f) => f.nivel === p.nivel);
        this.pisoActual.set(fresco ? { ...fresco } : { ...p });
      }
      this.configAplicada = v;
    });

    // Portada → intro.mp4: cuando el video de transición arranca (el estado
    // sigue en INICIO hasta que termina), la portada se despide con un fundido
    // de0.6s en vez de cortarse de golpe — transición video → video.
    // `portadaDespidio` evita repetir el fundido mientras ese video sigue
    // reproduciéndose; se rearma cuando no hay video en marcha (reposo).
    effect(() => {
      if (!this.isVideoPlaying()) {
        this.portadaDespidio = false;
      } else if (
        this.estadoActual() === 'INICIO' &&
        this.portadaLista() &&
        !this.portadaDespidio
      ) {
        this.portadaDespidio = true;
        this.portadaSaliendo.set(true);
        setTimeout(() => this.portadaSaliendo.set(false), 600);
      }
    });

  }

  private configAplicada = 0;

  ngOnInit() {
    // Al terminar de cargar la página: quita la carga y,2s después (el1s de
    // V1 +1s extra pedido), habilita la portada en video (00_Portada.mp4).
    const listo = () => {
      this.isLoading.set(false);
      setTimeout(() => this.portadaLista.set(true), 2000);
    };
    const img = new Image();
    img.onload = () => setTimeout(listo, 400);
    img.onerror = listo;
    img.src = this.currentPoster();

    // Warm-up: precarga los pósters del 360 en idle (cubre también la transición de intro)
    this.precargarPosters360();
  }

  private appReadyEnviado = false;

  abrirMenuPrincipal() {
    this.isSidenavOpen.set(true);
  }

  onMenuInicio() {
    if (this.isAnimating()) return;
    if (this.estadoActual() !== 'INICIO') {
      this.volverAtras();
    }
  }



  // --- MÉTODOS DE VIDEO Y NAVEGACIÓN (Se mantienen igual) ---
  private ejecutarSecuencia(pasos: VideoStep[]) {
    if (this.isAnimating()) return;
    this.zonaHover.set(false);
    this.mobileConfirmado.set(false);
    this.videoQueue = pasos;
    this.isAnimating.set(true);
    this.reproducirSiguienteDeLaCola();
  }

  private async reproducirSiguienteDeLaCola() {
    if (this.videoQueue.length === 0) {
      this.isAnimating.set(false);
      this.isVideoPlaying.set(false);
      this.posterOculto.set(false);
      this.pasoEnReproduccion = null;
      return;
    }

    const paso = this.videoQueue.shift()!;
    this.pasoEnReproduccion = paso;
    this.targetPosterForEnd = `${this.pathFotos}${paso.poster}`;

    this.isVideoPlaying.set(false);
    this.posterOculto.set(false);
    this.revealToken++; // invalida rVFC pendientes del paso anterior
    this.esperandoInicioVideo = true;

    // 1) Esperamos la foto de destino (máx. 2s) ANTES de arrancar el video.
    //    Garantiza que al revelar al final del video el póster ya esté en caché:
    //    sin 2da descarga y sin flash de imagen equivocada/negra.
    await Promise.race([
      this.mediaCache.cargarPoster(this.targetPosterForEnd).catch(() => undefined),
      new Promise<void>((resolve) => setTimeout(resolve, 2000)),
    ]);

    // Si durante la espera la secuencia fue reemplazada, no arrancamos nada
    if (this.pasoEnReproduccion !== paso) return;

    // 2) Recién ahora asignamos la URL del video y lo reproducimos
    this.currentVideoUrl.set(`${this.pathVideos}${paso.video}`);
    this.esperandoInicioVideo = true;
    this.cdr.detectChanges();

    if (this.videoElement) {
      const videoNode = this.videoElement.nativeElement;
      videoNode.currentTime = 0;

      videoNode.play().then(() => {
        if (this.pasoEnReproduccion === paso) {
          this.perspectivaActual.set(paso.targetPerspectiva);
        }
      }).catch(e => console.error('Autoplay bloqueado o error al reproducir:', e));
    }
  }

//TODO
  private precargarPosters360() {
    const urls = [
      `${this.pathFotos}home.webp`,
      `${this.pathFotos}home_derecha.webp`,
      `${this.pathFotos}home_izquierda.webp`,
      `${this.pathFotos}Satelital/webp/Top_01.webp`,
    ];
    const cargar = () => this.mediaCache.precargarPosters(urls);
    if ('requestIdleCallback' in window) {
      window.requestIdleCallback(() => cargar(), { timeout: 3000 });
    } else {
      setTimeout(cargar, 1000);
    }
  }


  /** Velo blanco del top: entra rápido para cubrir el corte; se suelta cuando
   *  ya se ve el contenido de destino. El seguro evita una pantalla blanca
   *  eterna si el video de destino no llega a arrancar. */
  private activarVeloTop() {
    this.veloTop.set(true);
    if (this.veloSeguro) clearTimeout(this.veloSeguro);
    this.veloSeguro = setTimeout(() => this.veloTop.set(false), 3000);
  }

  private soltarVeloTop(ms = 350) {
    if (this.veloSeguro) {
      clearTimeout(this.veloSeguro);
      this.veloSeguro = null;
    }
    if (this.veloTimer) clearTimeout(this.veloTimer);
    this.veloTimer = setTimeout(() => {
      this.veloTop.set(false);
      this.veloTimer = null;
    }, ms);
  }

  onVideoTimeUpdate() {
    if (!this.videoElement || !this.pasoEnReproduccion) return;

    const videoNode = this.videoElement.nativeElement;

    // Cerca del final del video de entrada al top: el velo blanco entra ANTES
    // del corte (el plano de T tiene fondo blanco) para que no se note.
    if (
      this.pasoEnReproduccion.targetState === 'ADENTRO' &&
      videoNode.duration && !videoNode.paused &&
      videoNode.currentTime > videoNode.duration - 0.4
    ) {
      this.activarVeloTop();
    }

    // 1. Revelado: el video pasa a visible, pero el póster sigue ENCIMA
    //    (z-index) hasta que el browser confirma con requestVideoFrameCallback
    //    que un frame ya fue compuesto → jamás se pinta el video en negro.
    if (this.esperandoInicioVideo && videoNode.currentTime > 0.05) {
      this.esperandoInicioVideo = false;
      this.isVideoPlaying.set(true);
      this.revelarVideoCuandoPintado(videoNode);
      // Primer frame: si hay velo blanco (salida del top), se suelta ya —
      // el fundido blanco → video nítido es la transición de salida.
      if (this.veloTop()) this.soltarVeloTop(0);
      return;
    }

    // 2. Puntero de la foto de destino: se cambia el src del <img> mientras
    //    está oculto. El corte al final ocurre en onVideoEnded (sin
    //    anticipación: el video se reproduce completo, sin perder continuidad).
    if (!this.esperandoInicioVideo && videoNode.duration && !videoNode.paused) {
      this.currentPoster.set(this.targetPosterForEnd);
    }

  }

  /**
   * Mantiene el póster visible por encima del video recién revelado hasta que
   * el browser confirma (requestVideoFrameCallback) que compuso un frame. Si el
   * browser no lo soporta, retira el póster a los 150ms (sigue cubriendo el
   * video mientras tanto).
   */
  private revelarVideoCuandoPintado(videoNode: HTMLVideoElement): void {
    const token = ++this.revealToken;
    const confirmar = () => {
      if (token === this.revealToken) {
        this.posterOculto.set(true);
      }
    };
    const v = videoNode as HTMLVideoElement & {
      requestVideoFrameCallback?: (cb: () => void) => number;
    };
    if (typeof v.requestVideoFrameCallback === 'function') {
      v.requestVideoFrameCallback(confirmar);
    } else {
      setTimeout(confirmar, 150);
    }
  }
  /*
  onVideoTimeUpdate() {
    if (!this.esperandoInicioVideo || !this.videoElement || !this.pasoEnReproduccion) return;

    // Apenas el video emite su primer fotograma real (currentTime > 0.001),
    // ocultamos la foto estática de inmediato para revelar el video sin demora.
    if (this.videoElement.nativeElement.currentTime > 0.001) {
      this.esperandoInicioVideo = false;
      this.isVideoPlaying.set(true); // Esto quita la clase .hidden al video y la oculta al poster

      if (this.posterTimeoutRef) clearTimeout(this.posterTimeoutRef);
    }
  }

   */

  onVideoEnded() {
    const llegoAlTop = this.pasoEnReproduccion?.targetState === 'ADENTRO';
    if (this.pasoEnReproduccion) {
      // Corte final seco en el frame exacto: la foto de destino ya estaba
      // cargada y apuntando desde el bloque 2, así que es un cambio de
      // contenido casi imperceptible (el video termina en la misma escena).
      this.currentPoster.set(this.targetPosterForEnd);
      // El fondo extendido cambia en el MISMO corte (nunca a mitad del vuelo)
      this.backdropPoster.set(this.targetPosterForEnd);
      this.isVideoPlaying.set(false);
      this.posterOculto.set(false);
      this.estadoActual.set(this.pasoEnReproduccion.targetState);
    }

    // Velo blanco (llegada al top): se mantiene un instante tras el corte y
    // luego se suelta, revelando el plano de T con el overlay ya fundiéndose.
    if (llegoAlTop) {
      this.activarVeloTop();
      this.soltarVeloTop(350);
    }

    // Pasamos al siguiente paso en la cola sin esperas
    this.reproducirSiguienteDeLaCola();
  }


  iniciarDescubrimiento() {
    this.ejecutarSecuencia([
      { video: 'intro.mp4', poster: 'home.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' }
    ]);
  }

  girarDerecha() {
    if (this.perspectivaActual() === 'FRENTE') {
      this.ejecutarSecuencia([{ video: 'home_derecha.mp4', poster: 'home_derecha.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'DERECHA' }]);
    } else if (this.perspectivaActual() === 'IZQUIERDA') {
      this.ejecutarSecuencia([{ video: 'home_izquierda_reverse.mp4', poster: 'home.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' }]);
    } else if (this.perspectivaActual() === 'DERECHA') {
      this.ejecutarSecuencia([{ video: 'derecha_detras.mp4', poster: 'detras.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'DETRAS' }]);
    } else if (this.perspectivaActual() === 'DETRAS') {
      this.ejecutarSecuencia([{ video: 'detras_izquierda.mp4', poster: 'home_izquierda.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'IZQUIERDA' }]);
    }
  }

  girarIzquierda() {
    if (this.perspectivaActual() === 'FRENTE') {
      this.ejecutarSecuencia([{ video: 'home_izquierda.mp4', poster: 'home_izquierda.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'IZQUIERDA' }]);
    } else if (this.perspectivaActual() === 'DERECHA') {
      this.ejecutarSecuencia([{ video: 'home_derecha_reverse.mp4', poster: 'home.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' }]);
    } else if (this.perspectivaActual() === 'IZQUIERDA') {
      this.ejecutarSecuencia([{ video: 'izquierda_detras.mp4', poster: 'detras.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'DETRAS' }]);
    } else if (this.perspectivaActual() === 'DETRAS') {
      this.ejecutarSecuencia([{ video: 'detras_derecha.mp4', poster: 'home_derecha.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'DERECHA' }]);
    }
  }

  /**
   * Entrar al edificio. Si se pasa `pisoDestino` (FOCUS_UNIT del showroom),
   * aterriza directo en ese piso en vez del default T2.
   */
  entrarEdificio(pisoDestino?: Floor) {
    const sequence: VideoStep[] = [];
    if (this.perspectivaActual() === 'DERECHA') {
      sequence.push({ video: 'derecha_top.mp4', poster: 'Satelital/webp/Top_01.webp', targetState: 'ADENTRO', targetPerspectiva: 'FRENTE' });
    } else if (this.perspectivaActual() === 'IZQUIERDA') {
      sequence.push({ video: 'izquierda_top.mp4', poster: 'Satelital/webp/Top_01.webp', targetState: 'ADENTRO', targetPerspectiva: 'FRENTE' });
    } else if (this.perspectivaActual() === 'FRENTE') {
      sequence.push({ video: 'home_top.mp4', poster: 'Satelital/webp/Top_01.webp', targetState: 'ADENTRO', targetPerspectiva: 'FRENTE' });
    } else if (this.perspectivaActual() === 'DETRAS') {
      sequence.push({ video: 'detras_top.mp4', poster: 'Satelital/webp/Top_01.webp', targetState: 'ADENTRO', targetPerspectiva: 'FRENTE' });
    }
    const pisos = this.edificioCompleto();
    if (pisos.length > 0) {
      const pisoDefault = pisoDestino || pisos.find(f => f.nombre === 'T') || pisos[0];
      this.pisoActual.set(pisoDefault);
    }
    // Entrada manual: se borra cualquier resaltado previo de FOCUS_UNIT
    if (!pisoDestino) this.unidadResaltada.set(null);
    this.ejecutarSecuencia(sequence);
  }

  onEdificioClick() {
    if (this.esTactil && !this.mobileConfirmado()) {
      this.mobileConfirmado.set(true);
      return;
    }
    this.entrarEdificio();
  }

  @HostListener('document:click', ['$event'])
  onDocumentClick(e: Event) {
    if (!this.mobileConfirmado()) return;
    const el = e.target as Element | null;
    if (el && el.closest('.zona-entrada')) return;
    this.mobileConfirmado.set(false);
    this.zonaHover.set(false);
  }

  volverAtras() {
    // Salir del top: velo blanco para enmascarar el corte plano (fondo
    // blanco) → video (fondo nítido); se suelta en el primer frame del video.
    if (this.estadoActual() === 'ADENTRO') this.activarVeloTop();
    const sequence: VideoStep[] = [];
    if (this.estadoActual() === 'ADENTRO') {
      sequence.push({ video: 'top_reverse.mp4', poster: 'home.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' });
    } else if (this.estadoActual() === 'NAVEGANDO_360') {
      if (this.perspectivaActual() === 'DERECHA') {
        sequence.push({ video: 'home_derecha_reverse.mp4', poster: 'home.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' });
      } else if (this.perspectivaActual() === 'IZQUIERDA') {
        sequence.push({ video: 'home_izquierda_reverse.mp4', poster: 'home.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' });
      } else if (this.perspectivaActual() === 'DETRAS') {
        sequence.push({ video: 'detras_derecha.mp4', poster: 'home_derecha.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' });
        sequence.push({ video: 'home_derecha_reverse.mp4', poster: 'home.webp', targetState: 'NAVEGANDO_360', targetPerspectiva: 'FRENTE' });
      }
      sequence.push({ video: 'intro_reverse.mp4', poster: 'intro.webp', targetState: 'INICIO', targetPerspectiva: 'FRENTE' });
    }
    this.ejecutarSecuencia(sequence);
  }

  toggleFullscreen() {
    // Modo embebido: la pantalla completa es del showroom (pide la página
    // entera desde fuera del iframe). Adentro no la ofrecemos ni la llamamos.
    if (this.embebido || !document.fullscreenEnabled) return;
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().then(() => {
        this.isFullscreen.set(true);
      }).catch(e => console.error(e));
    } else {
      document.exitFullscreen().then(() => {
        this.isFullscreen.set(false);
      });
    }
  }

  // Clic en una unidad: en modo embebido se avisa a la web padre con el código
  // (UNIT_SELECTED 2.0, ella abre SU ficha); sin padre no hay acción local.
  onDeptoClick(apto: Apartment) {
    const piso = this.pisoActual();
    if (!piso) return;
    this.bridge.notificarUnidad(this.bridge.codigoDe(piso, apto));
  }

  // Método dedicado para manejar el cambio de piso seleccionado
  onFloorChanged(nuevoPiso: Floor) {
    this.pisoActual.set({ ...nuevoPiso });
    // Cambio manual del usuario: se borra el resaltado de FOCUS_UNIT
    this.unidadResaltada.set(null);
    this.cdr.detectChanges(); // Forzamos la detección de cambios
  }

  private targetPosterForEnd: string = '';
  private esperandoInicioVideo = false;
  private videoQueue: VideoStep[] = [];
  private pasoEnReproduccion: VideoStep | null = null;
  private revealToken = 0;
}
