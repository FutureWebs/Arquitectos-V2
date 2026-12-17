import {Component, Input, Output, EventEmitter, ElementRef, ViewChild, SimpleChanges, signal} from '@angular/core';
import {Apartment, Floor} from '../../models/building.models';
import {codigoDeUnidad} from '../../models/embed-protocol';
import {TranslatePipe} from '@ngx-translate/core';

@Component({
  selector: 'app-edificio-overlay',
  standalone: true,
  imports: [TranslatePipe],
  templateUrl: './edificio-overlay.component.html',
  styleUrls: ['./edificio-overlay.component.css']
})
export class EdificioOverlay {
  @Input({ required: true }) floorData!: Floor;
  @Input({ required: true }) listaPisos: Floor[] = [];
  @Input() isVisible = false;
  @Input() isFullscreen = false;
  /** Código de la unidad a resaltar (FOCUS_UNIT del showroom) — ver main.component */
  @Input() unidadResaltada: string | null = null;

  @Output() backPressed = new EventEmitter<void>();
  @Output() toggleFullscreen = new EventEmitter<void>();
  @Output() apartmentSelected = new EventEmitter<Apartment>();
  @Output() floorChanged = new EventEmitter<Floor>();

  @ViewChild('overlayContainer') overlayContainer!: ElementRef<HTMLDivElement>;

  /** Flash al cambiar de piso (lógica portada de V1): mientras dura, los SVGs
   *  de los deptos se ocultan para que la imagen nueva del piso y los SVGs
   *  se carguen/aparezcan al mismo tiempo. */
  isFloorFlashing = signal<boolean>(false);
  private flashTimer: ReturnType<typeof setTimeout> | null = null;

  ngOnChanges(changes: SimpleChanges) {
    if (changes['floorData']) {
      const prev: Floor | undefined = changes['floorData'].previousValue;
      const curr: Floor | undefined = changes['floorData'].currentValue;

      if (curr && prev && prev.nivel !== curr.nivel && this.isVisible) {
        this.triggerFloorFlash();
      }
    }

    if ((changes['isVisible'] && this.isVisible) || (changes['floorData'] && this.isVisible)) {
      this.centerScrollToMiddle();
    }
  }

  private triggerFloorFlash() {
    if (this.flashTimer) {
      clearTimeout(this.flashTimer);
    }
    this.isFloorFlashing.set(false);

    requestAnimationFrame(() => {
      this.isFloorFlashing.set(true);
      this.flashTimer = setTimeout(() => {
        this.isFloorFlashing.set(false);
        this.flashTimer = null;
      }, 150);
    });
  }

  ngOnDestroy() {
    if (this.flashTimer) {
      clearTimeout(this.flashTimer);
    }
  }

  get pisosInvertidosSinPrimero() {

    return this.listaPisos.slice().reverse().slice(1);
  }

  deptoNumero(apto: Apartment): string {
    // Rótulo = código de Skale On (protocolo 2.0): el campo `code` de data.json
    // o, si falta, el derivado `piso-número` (mismo formato histórico del plano).
    return codigoDeUnidad(this.floorData, apto);
  }

  /** ¿Es la unidad que el showroom pidió "ver en 3D"? (FOCUS_UNIT) */
  esResaltado(apto: Apartment): boolean {
    return this.unidadResaltada !== null && this.deptoNumero(apto) === this.unidadResaltada;
  }

  /** Ancho de la píldora del badge según el largo del código (mín. el ancho clásico). */
  anchoBadge(apto: Apartment): number {
    return Math.max(76, this.deptoNumero(apto).length * 8 + 44);
  }


  centerScrollToMiddle() {
    if (window.innerWidth < 1024) {
      // Usamos un pequeño delay y requestAnimationFrame para asegurar que Angular ya renderizó el DOM
      setTimeout(() => {
        requestAnimationFrame(() => {
          if (this.overlayContainer) {
            const container = this.overlayContainer.nativeElement;
            const scrollLeft = (container.scrollWidth - container.clientWidth) / 2;
            container.scrollLeft = scrollLeft;
          }
        });
      }, 60);
    }
  }

}

