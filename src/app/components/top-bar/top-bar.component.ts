import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { TranslatePipe } from '@ngx-translate/core';
@Component({
  selector: 'app-top-bar',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './top-bar.component.html',
  styleUrls: ['./top-bar.component.css']
})
export class TopBarComponent {
  // Inputs para controlar la visibilidad y estados de cada botón según el "momento" de la web
  @Input() mostrarMenuBtn: boolean = true;
  @Input() mostrarBackBtn: boolean = true;
  @Input() mostrarFullscreenBtn: boolean = true;
  @Input() mostrarActionBtns: boolean = false; // Galería + Ubicación (solo en home/360)
  @Input() isBlocked: boolean = false; // Desactiva todos los botones (ej: durante animaciones)
  @Input() isFullscreen: boolean = false;
  /**
   * Modo embebido (iframe del showroom): se ocultan menú, ubicación, galería
   * y pantalla completa — el showroom ya los tiene — y las esquinas de arriba
   * quedan libres para SUS controles (80×80 izq / 136×80 der, píxeles CSS del
   * iframe). El botón volver se reubica abajo a la izquierda (ver CSS).
   */
  @Input() embebido: boolean = false;

  /**
   * Si el documento no puede ir a pantalla completa (iframe sin permiso →
   * document.fullscreenEnabled === false), el botón no tiene sentido: se oculta.
   */
  readonly fullscreenDisponible =
    typeof document !== 'undefined' && document.fullscreenEnabled;

  // Outputs para emitir las acciones al componente padre
  @Output() menuClicked = new EventEmitter<void>();
  @Output() backClicked = new EventEmitter<void>();
  @Output() fullscreenToggled = new EventEmitter<void>();
  @Output() galleryClicked = new EventEmitter<void>();

  ubicacionUrl = 'https://maps.app.goo.gl/N3P3VjhsurUdVeBo8';

  onMenuClick() {
    this.menuClicked.emit();
  }

  onBackClick() {
    this.backClicked.emit();
  }

  toggleFullscreen() {
    this.fullscreenToggled.emit();
  }

  onGalleryClick() {
    this.galleryClicked.emit();
  }
}
