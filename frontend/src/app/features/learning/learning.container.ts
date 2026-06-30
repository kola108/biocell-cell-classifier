import { ChangeDetectionStrategy, Component, inject, signal, type OnDestroy, type OnInit } from '@angular/core';
import { AlbumStore } from '../../core/data-access/album/album.store';
import { ImageViewerComponent } from '../../shared/ui/image-viewer/image-viewer.component';
import { SpinnerComponent } from '../../shared/ui/spinner/spinner.component';
import { TranslatePipe } from '../../core/i18n/translate.pipe';

/**
 * Smart container (admin): the Learning tab. Shows every image taught to the
 * model in two groupings — verification (system × magnification × good/bad) and
 * diagnosis (per condition). Click an image to zoom.
 */
@Component({
  selector: 'app-learning-container',
  imports: [ImageViewerComponent, SpinnerComponent, TranslatePipe],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './learning.container.html',
})
export class LearningContainer implements OnInit, OnDestroy {
  protected readonly album = inject(AlbumStore);
  protected readonly viewing = signal<string | null>(null);

  ngOnInit(): void {
    void this.album.loadLearning();
  }

  ngOnDestroy(): void {
    this.album.clearLearning();
  }
}
