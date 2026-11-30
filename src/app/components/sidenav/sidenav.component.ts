import { Component, EventEmitter, Input, Output } from '@angular/core';
import { CommonModule } from '@angular/common';
import { Router } from '@angular/router';
import { TranslatePipe } from '@ngx-translate/core';

@Component({
  selector: 'app-sidenav',
  standalone: true,
  imports: [CommonModule, TranslatePipe],
  templateUrl: './sidenav.component.html',
  styleUrls: ['./sidenav.component.css']
})
export class SidenavComponent {
  @Input() isOpen: boolean = false;
  @Input() enInicio: boolean = false;
  @Output() closeSidenav = new EventEmitter<void>();
  @Output() galleryClicked = new EventEmitter<void>();
  @Output() tourClicked = new EventEmitter<void>();
  @Output() videosClicked = new EventEmitter<void>();
  @Output() inicioClicked = new EventEmitter<void>();

  ubicacionUrl = 'https://maps.app.goo.gl/N3P3VjhsurUdVeBo8';
  anio = new Date().getFullYear();
  galeriaOpen = false;

  constructor(private router: Router) {}

  close() {
    this.closeSidenav.emit();
  }

  onInicio() {
    this.close();
    this.inicioClicked.emit();
  }

  onGaleria() {
    this.close();
    this.galleryClicked.emit();
  }

  onTour360() {
    this.close();
    this.tourClicked.emit();
  }

  onVideos() {
    this.close();
    this.videosClicked.emit();
  }

  goToLogin() {
    this.close();
    this.router.navigate(['/login']);
  }
}
