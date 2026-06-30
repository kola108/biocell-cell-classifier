import { ChangeDetectionStrategy, Component, computed, inject } from '@angular/core';
import { ConnectionFormComponent } from '../../shared/ui/connection-form/connection-form.component';
import { ConfigStore } from '../../core/data-access/config/config.store';
import { ModelStore } from '../../core/data-access/model/model.store';

/** Smart container: wires connection settings + model status to the form. */
@Component({
  selector: 'app-connection-container',
  imports: [ConnectionFormComponent],
  changeDetection: ChangeDetectionStrategy.OnPush,
  templateUrl: './connection.container.html',
})
export class ConnectionContainer {
  protected readonly config = inject(ConfigStore);
  protected readonly model = inject(ModelStore);

  protected readonly statusText = computed(() => {
    switch (this.model.status()) {
      case 'idle':
        return '';
      case 'loading':
        return 'Checking…';
      case 'error':
        return this.model.error() ?? 'Error';
      default: {
        const classes = this.model.classes();
        const loaded = this.model.modelLoaded() ? 'yes' : 'no';
        const dx = this.model.diagnosisClasses();
        const dxLoaded = this.model.diagnosisLoaded() ? 'yes' : 'no';
        return (
          `Verification model: ${loaded} · Classes: ${classes.length ? classes.join(', ') : '(none yet)'}\n` +
          `Diagnosis model: ${dxLoaded} · Conditions: ${dx.length ? dx.join(', ') : '(none yet)'}`
        );
      }
    }
  });
}
